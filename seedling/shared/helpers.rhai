// spec: SDPUB#published-version
// Publishing adds the release's image tag and the Tamanu version it carries to the
// metadata table of seedling.toml. A definition run from the repository has
// neither.
let published = app.metadata();
let published = if published.tag != () {
    #{ tag: published.tag, release: std::parse_version_semver(published.version) }
} else {
    ()
};

// spec: SDUPG#version-parameter
// The release a tag names, or () for a tag that names none. The published tag
// is read as the release the metadata names, without parsing the tag.
let release_of = |tag| {
    if published != () && tag == published.tag { return published.release; }
    try { return std::parse_version_semver(tag); } catch { return (); }
};

// Comparing a version with () throws, so a missing release is found by its type.
let same_minor = |a, b| type_of(a) != "()" && a.major() == b.major() && a.minor() == b.minor();

// A required parameter can be unset while the definition is first registered,
// and reading one with value() then throws, so the parts read it empty instead.
let stored = |param| {
    try { return param.value(); } catch { return ""; }
};

let hex_secret = |v| {
    if v.len() != 64 { throw "must be 64 hexadecimal digits"; }
    try { std::decode_hex(v); } catch { throw "must be 64 hexadecimal digits"; }
};
