//! Folder exports choose their own file names. Keep existing statements intact,
//! even if another export finishes while this one is being written.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use loanmaster_core::statements::{self, Statement, StatementConfig};
use loanmaster_reports::{Branding, Result, write_statement_pdf, write_statement_xlsx};

pub(super) fn save(folder: &Path, statement: &Statement, config: &StatementConfig, branding: &Branding, excel: bool) -> Result<PathBuf> {
    let mut temp = tempfile::NamedTempFile::new_in(folder)?.into_temp_path();
    let name = if excel {
        write_statement_xlsx(statement, config, branding, &temp)?;
        statements::excel_file_name(&statement.name, &statement.from, &statement.to)
    } else {
        write_statement_pdf(statement, config, branding, &temp)?;
        let member = statements::safe_file_name(&statement.name);
        format!("{member}_statement_{}_to_{}.pdf", statement.from, statement.to)
    };

    let (stem, ext) = name.rsplit_once('.').expect("a PDF or workbook extension");
    let mut path = folder.join(&name);
    let mut sequence = 1;
    loop {
        match temp.persist_noclobber(&path) {
            Ok(()) => return Ok(path),
            Err(e) if e.error.kind() == ErrorKind::AlreadyExists => {
                temp = e.path;
                sequence += 1;
                path = folder.join(format!("{stem} ({sequence}).{ext}"));
            }
            Err(e) => return Err(e.error.into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use loanmaster_core::{Journal, db::members::MemberDetails, db::model::Fund, funds};
    use std::fs;

    #[test]
    fn exports_name_the_period_and_keep_existing_copies() {
        let journal = Journal::open_in_memory().unwrap();
        let member = journal
            .members()
            .add(&MemberDetails {
                name: "Ann/K".into(),
                ..Default::default()
            })
            .unwrap();
        funds::deposit(&journal, Fund::Savings, member, 2500.0, "2024-02-29", "").unwrap();
        let config = StatementConfig::default();
        let statement = statements::prepare(&journal, member, "2024-02-01", "2024-02-29", &config).unwrap();
        for (excel, stem, ext, signature) in [
            (false, "AnnK_statement_2024-02-01_to_2024-02-29", "pdf", b"%PDF-".as_slice()),
            (true, "Statement_AnnK_2024-02-01_to_2024-02-29", "xlsx", b"PK".as_slice()),
        ] {
            let dir = tempfile::tempdir().unwrap();
            let original = dir.path().join(format!("{stem}.{ext}"));
            fs::write(&original, b"earlier export").unwrap();
            for copy in [2, 3] {
                let saved = save(dir.path(), &statement, &config, &Branding::default(), excel).unwrap();
                let path = dir.path().join(format!("{stem} ({copy}).{ext}"));
                assert_eq!(saved, path);
                assert!(fs::read(path).unwrap().starts_with(signature));
            }
            assert_eq!(fs::read(original).unwrap(), b"earlier export");
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 3);
        }
    }
}
