// Gates are declared in the order Seedling runs them when several are due at
// once.

// spec: SDUPG#postgresql
// Fails while the volume holds data from a major other than this definition's.
let postgres_check = app.job("postgres-check")
    .image(POSTGRES_IMAGE)
    .user("postgres")
    .mount(POSTGRES_ROOT, postgres_volume)
    .command(["sh", "-c", `(${POSTGRES_PROBE}); found=$?; [ "$found" -eq 0 ] || [ "$found" -eq ${POSTGRES_MAJOR} ]`])
    .deadline("1m");

// Keyed on the major alone: a newer version in the same major is an image
// change, which restarts the database without the gate.
let postgres = app.gate("postgres")
    .key(POSTGRES_MAJOR)
    .exclusive(app.select(#{ types: [ResourceType.Deployment], names: parts + ["postgres"] }))
    .check(postgres_check)
    .run(|rt| {
        let found = probe_postgres.call(rt);
        if found == 0 || found == POSTGRES_MAJOR { return; }
        if found > POSTGRES_MAJOR {
            throw `the database holds PostgreSQL ${found} data, newer than this definition's PostgreSQL ${POSTGRES_MAJOR}; restore the database volume from the snapshot taken before it was upgraded`;
        }
        // spec: SDUPG#crossing-a-postgresql-major
        // PostgreSQL 18 is the first major a Tamanu definition has run, so no
        // older data comes from one.
        throw `the database holds PostgreSQL ${found} data, older than any this definition upgrades from; it upgrades none older than PostgreSQL ${POSTGRES_MAJOR}`;
    });
app.deployment("postgres").after(postgres);

// spec: SDDEF#database
// Sets the role's password, which the image sets only when it creates the
// database, to the one derived from the app's seed.
let database_password_gate = app.gate("database-password")
    .key(database_password)
    .after(app.deployment("postgres"))
    .run(|rt| {
        rt.exec(app.deployment("postgres"),
            ["sh", "-c", `echo "ALTER ROLE tamanu PASSWORD :'password'" | psql --username=tamanu --dbname=tamanu --set=ON_ERROR_STOP=1 --set=password="$PASSWORD"`],
            #{ env: #{ PASSWORD: database_password } }
        ).ensure_success();
    });

// spec: SDDEF#readiness-check
let readiness_check = configure.call(app.job("readiness-check"))
    .arg(["checkReadiness"])
    .deadline("1m");

let readiness = app.gate("readiness")
    .key(stored.call(crypto_key))
    .after(database_password_gate)
    .check(readiness_check, #{ interval: "5m" });

// spec: SDUPG#checking-the-migrations
let migrations_check = configure.call(app.job("migrations-check"))
    .arg(["just-migrate", "list", "--pending", "--check"])
    .deadline("2m");

// spec: SDUPG#the-upgrade
let upgrade = app.gate("upgrade")
    .key(stored.call(version))
    .after(readiness)
    .exclusive(app.select(#{ types: [ResourceType.Deployment], names: parts }))
    .check(migrations_check)
    .run(|rt| {
        rt.start(configure.call(app.job())
            .description("Upgrade")
            .arg(["upgrade"])
        ).terminated_eventually().ensure_success();
    });

for name in parts {
    app.deployment(name).after([readiness, upgrade]);
}
// The frontends keep serving the previous release until the upgrade succeeds.
for name in frontends {
    app.deployment(name).after(upgrade);
}

// spec: SDDEF#ingress
let https_hosts = [];
for origin in origins {
    if origin != () && origin.scheme == "https" { https_hosts.push(origin.host); }
}
app.gate("certificates")
    .key(https_hosts)
    .run(|rt| { rt.warm_certs(app).ready(); });
