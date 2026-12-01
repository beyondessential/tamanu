// spec: SDDEF#database
// The server's PostgreSQL database, run by the definition itself.

// Every definition in a Tamanu minor names the same major.
const POSTGRES_IMAGE = "docker.io/library/postgres:18.7";
const POSTGRES_MAJOR = 18;

// The image keeps each major's data in its own directory beneath this one, as
// <major>/docker, so data from another major is never read as this one's.
const POSTGRES_ROOT = "/var/lib/postgresql";

let postgres_volume = app.volume("postgres");
let database_svc = app.service("database");

// Derived from the app's seed, so it changes only when the seed is rotated, and
// the database-password gate then sets it on the role.
let database_password = std::encode_hex(std::random_bytes("database-password", 32));
let database_url = `postgres://tamanu:${database_password}@localmount:5432/tamanu`;

// The parts reach the database through the service, at `localmount`.
let connect_database = |c| {
    c.mount(database_svc.port(5432)).env("DATABASE_URL", database_url)
};

// The image's entrypoint starts as root, takes ownership of the data directory
// and drops to the postgres user, which needs these capabilities back.
app.deployment("postgres")
    .image(POSTGRES_IMAGE)
    .scale(1)
    .on_update(OnUpdate.Replace)
    .env("POSTGRES_USER", "tamanu")
    .env("POSTGRES_DB", "tamanu")
    .env("POSTGRES_PASSWORD", database_password)
    .mount(POSTGRES_ROOT, postgres_volume)
    .mount("/var/run/postgresql", app.volume("postgres-socket").tmpfs())
    .cap_add("CHOWN")
    .cap_add("FOWNER")
    .cap_add("DAC_OVERRIDE")
    .cap_add("SETUID")
    .cap_add("SETGID")
    .stop_signal("SIGINT")
    .stop_timeout("2m")
    .healthcheck(#{
        kind: "command",
        cmd: ["pg_isready", "--username=tamanu", "--dbname=tamanu"],
        interval: "10s",
        // Crash recovery after an unclean stop can take a while, and replacing
        // the instance would only start it again.
        on_failure: "monitor",
    })
    .tcp(5432, database_svc.port(5432));

// Exits with the highest PostgreSQL major the volume holds data for, or 0 when
// it holds none.
const POSTGRES_PROBE = `found=0
for v in ${POSTGRES_ROOT}/*/docker/PG_VERSION; do
    [ -f "$v" ] || continue
    major=$(cat "$v")
    [ "$major" -gt "$found" ] && found=$major
done
exit $found`;

let probe_postgres = |rt| {
    let host = rt.start(app.job()
        .image(POSTGRES_IMAGE)
        .user("postgres")
        .command(IDLE_CMD)
        .mount(POSTGRES_ROOT, postgres_volume));
    host.running();
    let found = rt.exec(host, ["sh", "-c", POSTGRES_PROBE]).exit_code();
    rt.stop(host);
    found
};

// spec: SDDEF#database
app.on_shell("psql", |_rt, shell, _param| {
    shell.attach(app.job()
        .image(POSTGRES_IMAGE)
        .user("postgres")
        .mount(database_svc.port(5432))
        .env("PGHOST", "localmount")
        .env("PGPORT", "5432")
        .env("PGUSER", "tamanu")
        .env("PGDATABASE", "tamanu")
        .env("PGPASSWORD", database_password)
        .env("PSQL_HISTORY", "/tmp/.psql_history")
        .command(["psql"]));
}, #{ description: "psql, connected to the server's database" });
