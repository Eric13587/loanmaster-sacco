//! Rebuild the bundled fictional account from LoanMaster's real calculations.
//! This deliberately accepts no path to a journal.
use loanmaster_core::{
    Journal, Result, dates,
    db::{members::MemberDetails, model::Fund},
    funds::{self, Posting},
    loans::service,
    portal,
};

fn main() -> Result<()> {
    let j = Journal::open_in_memory()?;
    j.set_today(dates::parse("2026-12-13").unwrap());
    let id = j.members().add(&MemberDetails {
        name: "Amani Kamau".into(),
        ..Default::default()
    })?;
    let deposit = |fund: Fund, date: &str, amount: f64| {
        funds::post(&j, Posting::new(fund, id, date, fund.credit(), amount, ""))
    };
    deposit(Fund::Savings, "2025-12-20", 125_000.0)?;
    service::issue(&j, id, 100_000.0, 20, "2026-02-05", Some(0.15))?;
    service::catch_up(&j, id, "L-001", Some("2026-12-05"))?;
    for m in 1..=12 {
        let day = format!("2026-{m:02}");
        deposit(
            Fund::Savings,
            &format!("{day}-08"),
            if m == 10 { 10_000.0 } else { 5_000.0 },
        )?;
        deposit(Fund::Christmas, &format!("{day}-04"), 2000.0)?;
        deposit(Fund::Benevolent, &format!("{day}-02"), 500.0)?;
    }
    funds::post(
        &j,
        Posting::new(Fund::Savings, id, "2026-08-10", "Withdrawal", 5000.0, ""),
    )?;
    println!(
        "{}",
        serde_json::to_string_pretty(&portal::snapshot(&j, id)?).unwrap()
    );
    Ok(())
}
