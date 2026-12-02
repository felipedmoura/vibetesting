//! Secret variable values, kept only in the OS keychain (Windows Credential
//! Manager, macOS Keychain, Secret Service on Linux). The engine and SQLite
//! only ever see the opaque reference.

use crate::error::CommandError;
use keyring::Entry;

const SERVICE: &str = "br.com.vibetesting.desktop";
const PREFIX: &str = "vt-secret-";
const MAX_SECRET_BYTES: usize = 4096;

/// Mirrors `isSecretRef` in packages/contracts/src/secret-ref.ts.
pub fn is_secret_ref(value: &str) -> bool {
    let Some(uuid) = value.strip_prefix(PREFIX) else {
        return false;
    };
    let groups: Vec<&str> = uuid.split('-').collect();
    groups.len() == 5
        && groups.iter().zip([8, 4, 4, 4, 12]).all(|(group, length)| {
            group.len() == length
                && group
                    .chars()
                    .all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
        })
}

fn entry(secret_ref: &str) -> Result<Entry, CommandError> {
    if !is_secret_ref(secret_ref) {
        return Err(CommandError::invalid_request("Invalid secret reference"));
    }
    Entry::new(SERVICE, secret_ref).map_err(|_| CommandError::internal("Keychain unavailable"))
}

pub fn store(secret_ref: &str, value: &str) -> Result<(), CommandError> {
    if value.len() > MAX_SECRET_BYTES {
        return Err(CommandError::invalid_request("Secret too large"));
    }
    entry(secret_ref)?
        .set_password(value)
        .map_err(|_| CommandError::internal("Could not store secret"))
}

pub fn exists(secret_ref: &str) -> Result<bool, CommandError> {
    match entry(secret_ref)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(_) => Err(CommandError::internal("Keychain unavailable")),
    }
}

/// Reads a secret for the engine (ADR 0004). A missing or unreadable entry is `None`;
/// the value is never logged.
pub fn read(secret_ref: &str) -> Option<String> {
    match entry(secret_ref).ok()?.get_password() {
        Ok(value) => Some(value),
        Err(keyring::Error::NoEntry) => None,
        Err(_) => {
            eprintln!("[vibetesting] could not read a secret from the keychain");
            None
        }
    }
}

/// Deletes a secret the engine no longer references. Missing entries are fine.
pub fn release(secret_ref: &str) {
    if let Ok(entry) = entry(secret_ref) {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(error) => eprintln!("[vibetesting] failed to release secret: {error}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_secret_refs() {
        assert!(is_secret_ref(
            "vt-secret-0b6f1a52-3c2d-4e8f-9a1b-2c3d4e5f6a7b"
        ));
        assert!(!is_secret_ref(
            "vt-secret-0B6F1A52-3c2d-4e8f-9a1b-2c3d4e5f6a7b"
        ));
        assert!(!is_secret_ref("other-0b6f1a52-3c2d-4e8f-9a1b-2c3d4e5f6a7b"));
        assert!(!is_secret_ref("vt-secret-../../etc"));
    }
}
