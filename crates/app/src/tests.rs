//! The window, driven headlessly. Set `LOANMASTER_SHOTS` to a folder to have
//! each test save what it drew there, for looking at.

use std::path::Path;

use eframe::egui;
use egui_kittest::Harness;
use egui_kittest::kittest::Queryable;
use loanmaster_core::Journal;
use loanmaster_core::db::members::MemberDetails;
use loanmaster_core::db::model::Fund;
use loanmaster_core::funds::{self, Posting};
use loanmaster_core::loans::service::{catch_up, issue};
use loanmaster_core::membership;

use crate::app::LoanMasterApp;
use crate::workspace::Workspace;

/// A small society: ten members, most saving, several borrowing, one
/// behind, one retired.
pub fn sample() -> Journal {
    let journal = Journal::open_in_memory().unwrap();
    journal.settings().set("org_name", "Sample Savings & Credit Society").unwrap();
    let people = [
        ("ANN WANJIRU", "0722 111 201", "PF1001"),
        ("PETER MWANGI", "0722 111 202", "PF1002"),
        ("GRACE ACHIENG", "0722 111 203", "PF1003"),
        ("JOHN OTIENO", "0722 111 204", "PF1004"),
        ("MARY NJERI", "0722 111 205", "PF1005"),
        ("DAVID KIPROP", "0722 111 206", "PF1006"),
        ("ESTHER WAMBUI", "0722 111 207", "PF1007"),
        ("JAMES MUTUA", "0722 111 208", "PF1008"),
        ("LUCY AKINYI", "0722 111 209", "PF1009"),
        ("SAMUEL KARIUKI", "0722 111 210", "PF1010"),
    ];
    let mut ids = Vec::new();
    for (name, phone, pf) in people {
        let id = membership::add(&journal, &MemberDetails { name: name.into(), phone: phone.into(), pf_no: pf.into(), ..Default::default() }).unwrap();
        for month in 1..=9 {
            funds::post(&journal, Posting::new(Fund::Savings, id, &format!("2026-{month:02}-05"), "Deposit", 2500.0, "")).unwrap();
        }
        ids.push(id);
    }
    for (i, (principal, months, through)) in
        [(100_000.0, 20, "2026-10-01"), (250_000.0, 24, "2026-10-01"), (60_000.0, 12, "2026-06-01"), (150_000.0, 18, "2026-10-01")]
            .into_iter()
            .enumerate()
    {
        issue(&journal, ids[i], principal, months, "2026-01-01", Some(0.15)).unwrap();
        catch_up(&journal, ids[i], "L-001", Some(through)).unwrap();
    }
    membership::leave(&journal, ids[9], "Retired", Some("2026-09-30")).unwrap();
    journal
}

fn harness(journal: Journal) -> Harness<'static, LoanMasterApp> {
    let mut harness = Harness::builder().with_size(egui::vec2(1240.0, 780.0)).build_eframe(move |cc| {
        egui_extras::install_image_loaders(&cc.egui_ctx);
        LoanMasterApp::with_workspace(Workspace::in_memory(journal))
    });
    harness.run();
    // A blinking cursor repaints on a timer, which a slow render can catch
    // in the middle of a run.
    harness.ctx.all_styles_mut(|style| style.visuals.text_cursor.blink = false);
    harness.run();
    harness
}

/// The software renderer the screenshots use crashes when several tests
/// render at once, so they take turns.
static RENDERING: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn shot(harness: &mut Harness<'_, LoanMasterApp>, name: &str) {
    if let Some(dir) = std::env::var_os("LOANMASTER_SHOTS") {
        let _turn = RENDERING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let image = harness.render().expect("the window renders");
        image.save(Path::new(&dir).join(format!("{name}.png"))).unwrap();
    }
}

#[test]
fn the_dashboard_shows_the_portfolio_and_every_member() {
    let mut harness = harness(sample());
    harness.get_by_label("ANN WANJIRU");
    harness.get_by_label("SAMUEL KARIUKI");
    harness.get_by_label("Loans in Arrears  ›");
    shot(&mut harness, "dashboard");
}

#[test]
fn the_search_narrows_the_list() {
    let mut harness = harness(sample());
    harness.get_by_role(egui::accesskit::Role::TextInput).focus();
    harness.run();
    harness.get_by_role(egui::accesskit::Role::TextInput).type_text("pf1003");
    harness.run();
    harness.get_by_label("GRACE ACHIENG");
    assert!(harness.query_by_label("ANN WANJIRU").is_none());
    shot(&mut harness, "dashboard_search");
}

#[test]
fn a_new_member_is_added_from_the_form() {
    let mut harness = harness(sample());
    harness.get_by_label("+ New Member").click();
    harness.run();
    shot(&mut harness, "member_form");
    harness.get_by_label("Add Member").click();
    harness.run();
    harness.get_by_label("Name is required");
}

#[test]
fn the_arrears_tile_lists_who_is_behind() {
    let mut harness = harness(sample());
    harness.get_by_label("Loans in Arrears  ›").click();
    harness.run();
    // Grace has missed July to October; the window lists her beside the
    // dashboard's own row.
    harness.get_by_label_contains("member(s) ·");
    assert_eq!(harness.get_all_by_label("GRACE ACHIENG").count(), 2);
    shot(&mut harness, "arrears");
}

fn member_id(harness: &Harness<'_, LoanMasterApp>, name: &str) -> i64 {
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    journal.members().all().unwrap().into_iter().find(|m| m.name == name).unwrap().id
}

fn open_member(harness: &mut Harness<'_, LoanMasterApp>, name: &str) -> i64 {
    let id = member_id(harness, name);
    harness.state_mut().workspace.as_mut().unwrap().open_member(id);
    harness.run();
    id
}

#[test]
fn a_members_ledger_shows_each_loan_with_its_history() {
    let mut harness = harness(sample());
    open_member(&mut harness, "GRACE ACHIENG");
    harness.get_by_label_contains("OVERDUE SINCE");
    harness.get_by_label("Loan Issued");
    shot(&mut harness, "member_loans");
}

#[test]
fn a_loan_is_issued_from_the_form() {
    let mut harness = harness(sample());
    let david = open_member(&mut harness, "DAVID KIPROP");
    let inputs: Vec<_> = harness.get_all_by_role(egui::accesskit::Role::TextInput).collect();
    inputs[0].focus();
    harness.run();
    harness.get_all_by_role(egui::accesskit::Role::TextInput).next().unwrap().type_text("50000");
    harness.run();
    harness.get_all_by_role(egui::accesskit::Role::TextInput).nth(1).unwrap().focus();
    harness.run();
    harness.get_all_by_role(egui::accesskit::Role::TextInput).nth(1).unwrap().type_text("10");
    harness.run();
    harness.get_by_label_contains("a month;");
    shot(&mut harness, "member_new_loan");
    harness.get_by_label("Issue Loan").click();
    harness.run();
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    let loan = journal.loans().by_ref(david, "L-001").unwrap().expect("the loan was issued");
    assert_eq!((loan.principal, loan.installment), (50000.0, 5750.0));
}

#[test]
fn the_deduct_button_takes_the_next_month() {
    let mut harness = harness(sample());
    let grace = open_member(&mut harness, "GRACE ACHIENG");
    let before = harness.state().workspace.as_ref().unwrap().journal.loans().by_ref(grace, "L-001").unwrap().unwrap().next_due_date;
    harness.get_by_label("Deduct").click();
    harness.run();
    let after = harness.state().workspace.as_ref().unwrap().journal.loans().by_ref(grace, "L-001").unwrap().unwrap().next_due_date;
    assert_eq!((before.as_deref(), after.as_deref()), (Some("2026-07-01"), Some("2026-08-01")));
}

#[test]
fn the_savings_tab_lists_every_deposit() {
    let mut harness = harness(sample());
    open_member(&mut harness, "ANN WANJIRU");
    harness.get_by_label("Savings / Shares").click();
    harness.run();
    assert_eq!(harness.get_all_by_label("Deposit").count(), 9);
    shot(&mut harness, "member_savings");
}

fn savings_windows(harness: &Harness<'_, LoanMasterApp>, id: i64) -> Vec<funds::suspensions::Window> {
    funds::suspensions::windows(&harness.state().workspace.as_ref().unwrap().journal, id).unwrap()
}

#[test]
fn savings_are_suspended_from_the_savings_tab_and_resumed() {
    let mut harness = harness(sample());
    let ann = open_member(&mut harness, "ANN WANJIRU");
    harness.get_by_label("Savings / Shares").click();
    harness.run();
    harness.get_by_label("⏸ Suspend…").click();
    harness.run();
    harness.get_by_label("Suspend Savings Contributions");
    // Her last deposit is September's, so it starts this month.
    harness.get_by_label_contains("contributions resume in");
    shot(&mut harness, "savings_suspend");
    harness.get_by_label("Suspend").click();
    harness.run();
    assert_eq!(savings_windows(&harness, ann).len(), 1);
    harness.get_by_label_contains("⏸ SUSPENDED — RESUMES");
    harness.get_by_label("⏸ Suspended");
    shot(&mut harness, "savings_suspended");

    // Resumed in the month it began, it has paused nothing: it goes.
    harness.get_by_label("▶ Resume…").click();
    harness.run();
    harness.get_by_label("Resume").click();
    harness.run();
    assert!(savings_windows(&harness, ann).is_empty());
    assert!(harness.query_by_label("⏸ Suspended").is_none());
}

#[test]
fn a_loan_suspension_over_recorded_deductions_removes_them() {
    let mut harness = harness(sample());
    let grace = open_member(&mut harness, "GRACE ACHIENG");
    let repayments = |harness: &Harness<'_, LoanMasterApp>| {
        let journal = &harness.state().workspace.as_ref().unwrap().journal;
        journal.ledger().for_loan(grace, "L-001").unwrap().iter().filter(|r| r.event_type == "Repayment").count()
    };
    let loan = harness.state().workspace.as_ref().unwrap().journal.loans().by_ref(grace, "L-001").unwrap().unwrap().id;
    assert_eq!(repayments(&harness), 5);
    // She was away from March, though her March to May deductions were
    // recorded. (The date picker cannot be driven, so the dialog opens on it.)
    let start = chrono::NaiveDate::from_ymd_opt(2026, 3, 1).unwrap();
    let dialog = crate::dialogs::loan::Suspend::new(loan, grace, "L-001", start);
    harness.state_mut().workspace.as_mut().unwrap().dialogs.push(dialog.into());
    harness.run();
    harness.get_by_label("Suspend").click();
    harness.run();
    harness.get_by_label_contains("L-001 already has 3 deductions between 2026-03-01 and 2026-06-01");
    assert!(harness.query_by_label("Only Record It").is_none());
    shot(&mut harness, "loan_suspend_over_deductions");
    harness.get_by_label("Remove Them and Suspend").click();
    harness.run();
    assert_eq!(repayments(&harness), 2);
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    assert_eq!(journal.loans().suspensions_for_loan(loan).unwrap().len(), 1);
    assert_eq!(loanmaster_core::loans::projection::reconcile_problem(journal, grace, "L-001").unwrap(), None);
}


// ------------------------------------------------------------ Ledger Grid

fn open_grid(harness: &mut Harness<'_, LoanMasterApp>) {
    let ws = harness.state_mut().workspace.as_mut().unwrap();
    ws.open_grid();
    if let crate::workspace::Screen::Grid(grid) = &mut ws.screen {
        // Narrow enough that October is on screen: the harness clicks where
        // a cell is drawn.
        let month = |m: u32| chrono::NaiveDate::from_ymd_opt(2026, m, 1).unwrap();
        grid.set_range(month(4), month(10));
    }
    harness.run();
}

fn savings(harness: &Harness<'_, LoanMasterApp>, name: &str) -> f64 {
    let id = member_id(harness, name);
    harness.state().workspace.as_ref().unwrap().journal.funds().balance(Fund::Savings, id).unwrap()
}

fn on_grid(harness: &Harness<'_, LoanMasterApp>) -> bool {
    matches!(harness.state().workspace.as_ref().unwrap().screen, crate::workspace::Screen::Grid(_))
}

/// Select a cell and type into it, as a person would.
fn type_into(harness: &mut Harness<'_, LoanMasterApp>, cell: &str, text: &str) {
    harness.get_by_label(cell).click();
    harness.run();
    harness.event(egui::Event::Text(text.into()));
    harness.run();
    harness.key_press(egui::Key::Enter);
    harness.run();
}

#[test]
fn the_grid_shows_each_savers_months() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("Ledger Grid");
    harness.get_by_label("ANN WANJIRU, Sep 2026");
    harness.get_by_label("TOTAL");
    // Retired Samuel is a past member: hidden until asked for.
    assert!(harness.query_by_label("SAMUEL KARIUKI, Sep 2026").is_none());
    shot(&mut harness, "grid_savings");
}

#[test]
fn a_typed_figure_is_staged_until_saved_and_the_save_can_be_undone() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "3000");
    harness.get_by_label_contains("1 unsaved change(s).");
    assert_eq!(savings(&harness, "ANN WANJIRU"), 22_500.0, "nothing is written before Save");
    shot(&mut harness, "grid_staged");

    harness.get_by_label("Save Changes").click();
    harness.run();
    assert_eq!(savings(&harness, "ANN WANJIRU"), 25_500.0);
    harness.get_by_label_contains("Saved —");

    harness.get_by_label("Undo Last Save").click();
    harness.run();
    harness.get_by_label("Undo Save").click();
    harness.run();
    assert_eq!(savings(&harness, "ANN WANJIRU"), 22_500.0);
}

#[test]
fn a_savings_suspension_typed_in_the_grid_closes_its_months() {
    let mut harness = harness(sample());
    let ann = member_id(&harness, "ANN WANJIRU");
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "@S=2");
    harness.get_by_label_contains("1 unsaved change(s).");
    harness.get_by_label("Save Changes").click();
    harness.run();
    assert_eq!(savings_windows(&harness, ann), [("2026-10-01".to_string(), Some("2026-12-01".to_string()))]);
    // October is closed to the grid now, and says why.
    harness.get_by_label("ANN WANJIRU, Oct 2026").click();
    harness.run();
    assert!(harness.query_all_by_label_contains("contributions are suspended from October 2026 to November 2026").count() > 0);
    shot(&mut harness, "grid_savings_suspended");
}

#[test]
fn a_busy_month_stays_readable_while_typed_and_after() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("ANN WANJIRU, Oct 2026").click();
    harness.run();
    harness.event(egui::Event::Text("2,000, @W=500, +@W=250".into()));
    harness.run();
    // The bar above the grid says what the text will do before it is staged.
    harness.get_by_label_contains("Enter stages it");
    shot(&mut harness, "grid_editing_busy");
    harness.key_press(egui::Key::Enter);
    harness.run();
    harness.get_by_label("ANN WANJIRU, Oct 2026").click();
    harness.run();
    harness.get_by_label_contains("unsaved: Leaves: Deposit 2,000; Withdrawal 500; Withdrawal 250");
    shot(&mut harness, "grid_busy_cell");
}

#[test]
fn typing_something_the_cell_cannot_take_says_why_before_enter() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("ANN WANJIRU, Oct 2026").click();
    harness.run();
    harness.event(egui::Event::Text("@X=5".into()));
    harness.run();
    assert!(harness.query_by_label_contains("Enter stages it").is_none());
    shot(&mut harness, "grid_editing_wrong");
}

#[test]
fn a_figure_the_cell_cannot_take_is_refused_with_the_reason() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "lots");
    harness.get_by_label_contains("ANN WANJIRU, Oct 2026:");
    assert!(harness.query_by_label_contains("unsaved change").is_none());
}

#[test]
fn fill_forward_proposes_the_missing_month_for_review() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("Fill Forward…").click();
    harness.run();
    // Nine active savers lack October; Samuel retired and is not shown.
    harness.get_by_label_contains("Propose 9 entries across 9 member(s)");
    shot(&mut harness, "grid_fill_forward");
    harness.get_by_label("Stage Them").click();
    harness.run();
    harness.get_by_label_contains("9 entries staged");
    assert_eq!(savings(&harness, "PETER MWANGI"), 22_500.0);
    harness.get_by_label("Save Changes").click();
    harness.run();
    assert_eq!(savings(&harness, "PETER MWANGI"), 25_000.0);
}

#[test]
fn a_whole_month_is_deleted_after_a_preview() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("Sep 2026").click();
    harness.run();
    harness.key_press(egui::Key::Delete);
    harness.run();
    harness.get_by_label("Delete Months");
    shot(&mut harness, "grid_delete_preview");
    harness.get_by_label("Stage Deletions").click();
    harness.run();
    harness.get_by_label_contains("deletion(s) staged in Sep 2026");
    harness.get_by_label("Save Changes").click();
    harness.run();
    assert_eq!(savings(&harness, "ANN WANJIRU"), 20_000.0);
}

#[test]
fn leaving_the_grid_asks_before_dropping_unsaved_work() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "3000");
    harness.get_by_label("⬅ Dashboard").click();
    harness.run();
    harness.get_by_label("Unsaved Changes");
    harness.get_by_label("Cancel").click();
    harness.run();
    assert!(on_grid(&harness), "Cancel stays");
    harness.get_by_label_contains("1 unsaved change(s).");

    harness.get_by_label("⬅ Dashboard").click();
    harness.run();
    harness.get_by_label("Discard").click();
    harness.run();
    assert!(!on_grid(&harness));
    assert_eq!(savings(&harness, "ANN WANJIRU"), 22_500.0);
}

#[test]
fn keys_pressed_in_front_of_the_grid_stay_with_the_window() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("ANN WANJIRU, Sep 2026").click();
    harness.run();
    let window = crate::dialogs::activity::ActivityLog::default();
    harness.state_mut().workspace.as_mut().unwrap().dialogs.push(window.into());
    harness.run();
    harness.key_press(egui::Key::Delete);
    harness.run();
    assert_eq!(harness.state().workspace.as_ref().unwrap().unsaved(), None, "Delete went to the window, not the grid");
    // With the window gone, the grid has the keys again.
    harness.state_mut().workspace.as_mut().unwrap().dialogs.clear();
    harness.run();
    harness.key_press(egui::Key::Delete);
    harness.run();
    assert!(harness.state().workspace.as_ref().unwrap().unsaved().is_some());
}

#[test]
fn the_loans_tab_lists_each_loan_and_its_missed_months() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.get_by_label("Loans").click();
    harness.run();
    harness.get_by_label("GRACE ACHIENG · L-001, Jul 2026");
    shot(&mut harness, "grid_loans");
    // Grace is due for July: the month takes her deduction.
    type_into(&mut harness, "GRACE ACHIENG · L-001, Jul 2026", "5750");
    harness.get_by_label_contains("1 unsaved change(s).");
    harness.get_by_label("Save Changes").click();
    harness.run();
    let grace = member_id(&harness, "GRACE ACHIENG");
    let loan = harness.state().workspace.as_ref().unwrap().journal.loans().by_ref(grace, "L-001").unwrap().unwrap();
    assert_eq!(loan.next_due_date.as_deref(), Some("2026-08-01"));
}

#[test]
fn f1_opens_the_help_for_the_tab_shown() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    harness.key_press(egui::Key::F1);
    harness.run();
    harness.get_by_label_contains("Ledger Grid Help — Savings / Shares");
    shot(&mut harness, "grid_help");
}

// ---------------------------------------------------------------- reports

/// Pick a menu entry the way a person would.
fn menu(harness: &mut Harness<'_, LoanMasterApp>, menu: &str, item: &str) {
    harness.get_by_label(menu).click();
    harness.run();
    harness.get_by_label(item).click();
    harness.run();
}

/// Let the task under way end, drawing frames as the window would. While
/// one runs, its progress keeps asking for frames, so `run` would not settle.
fn finish_task(harness: &mut Harness<'_, LoanMasterApp>) {
    let running = |harness: &Harness<'_, LoanMasterApp>| harness.state().workspace.as_ref().unwrap().task.is_some();
    for _ in 0..3000 {
        if !running(harness) {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(10));
        harness.step();
    }
    assert!(!running(harness), "the task ended");
    harness.run();
}

#[test]
fn the_members_list_is_saved_where_asked() {
    let mut harness = harness(sample());
    menu(&mut harness, "Reports", "Members List (Excel / PDF)…");
    shot(&mut harness, "members_list");
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("members.csv");
    crate::dialogs::files::ask::answer(&path);
    harness.get_by_label("Export…").click();
    harness.step();
    finish_task(&mut harness);
    let csv = std::fs::read_to_string(&path).unwrap();
    assert!(csv.contains("Name,PF No,ID No,Phone,Employment Status"), "{csv}");
    assert!(csv.contains("ANN WANJIRU,PF1001"), "{csv}");
}

#[test]
fn a_savings_quarter_report_is_written() {
    let mut harness = harness(sample());
    menu(&mut harness, "Reports", "Savings / Shares Report…");
    shot(&mut harness, "savings_report");
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("savings.csv");
    crate::dialogs::files::ask::answer(&path);
    harness.get_by_label("Save Report…").click();
    harness.step();
    finish_task(&mut harness);
    let csv = std::fs::read_to_string(&path).unwrap();
    assert!(csv.contains("Grand Total"), "{csv}");
    assert!(csv.contains("ANN WANJIRU"), "{csv}");
}

#[test]
fn statements_are_written_one_file_per_member() {
    let mut harness = harness(sample());
    menu(&mut harness, "Reports", "Statements…");
    harness.get_by_label("ANN WANJIRU  ·  PF1001  ·  0722 111 201").click();
    harness.run();
    harness.get_by_label("GRACE ACHIENG  ·  PF1003  ·  0722 111 203").click();
    harness.run();
    harness.get_by_label("2 selected");
    shot(&mut harness, "statements");
    let dir = tempfile::tempdir().unwrap();
    crate::dialogs::files::ask::answer(dir.path());
    harness.get_by_label("Generate…").click();
    harness.step();
    finish_task(&mut harness);
    harness.get_by_label("Batch complete");
    let mut written: Vec<String> = std::fs::read_dir(dir.path()).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).collect();
    written.sort();
    assert_eq!(written.len(), 2, "{written:?}");
    assert!(written[0].starts_with("ANN WANJIRU_statement_") && written[0].ends_with(".pdf"), "{written:?}");
}

#[test]
fn member_statement_uses_the_chosen_financial_period() {
    let journal = sample();
    journal.set_today(loanmaster_core::dates::parse("2026-12-18").unwrap());
    let mut harness = harness(journal);
    open_member(&mut harness, "ANN WANJIRU");
    harness.get_by_label("Statement…").click();
    harness.run();
    harness.get_by_label("ANN WANJIRU  ·  PF1001  ·  0722 111 201");
    assert!(harness.query_by_label("Select All").is_none());
    harness.get_by_label("Covers 1 Nov 2026 to 18 Dec 2026");
    let combo = egui::accesskit::Role::ComboBox;
    harness.get_all_by_role(combo).next().unwrap().click();
    harness.run();
    harness.get_by_label("Nov 2025 – Oct 2026").click();
    harness.run();
    harness.get_by_label("Covers 1 Nov 2025 to 31 Oct 2026");
    harness.get_all_by_role(combo).nth(1).unwrap().click();
    harness.run();
    shot(&mut harness, "financial_period_options");
    harness.get_by_label("Q2 · Feb – Apr").click();
    harness.run();
    harness.get_by_label("Covers 1 Feb 2026 to 30 Apr 2026");
    harness.get_by_label("Excel").click();
    harness.run();
    shot(&mut harness, "member_statement");
    let dir = tempfile::tempdir().unwrap();
    crate::dialogs::files::ask::answer(dir.path());
    harness.get_by_label("Save and open…").click();
    harness.step();
    finish_task(&mut harness);
    harness.get_by_label_contains("Statement saved to");
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    let path = dir.path().join("Statement_ANN WANJIRU_2026-02-01_to_2026-04-30.xlsx");
    let sheet = loanmaster_core::imports::excel::read_sheet(&path).unwrap();
    let cells: Vec<_> = sheet.rows.iter().flat_map(|row| row.values()).map(loanmaster_core::imports::excel::cell_text).collect();
    let content = cells.join("\n");
    assert!(content.contains("February 01, 2026 to April 30, 2026"));
    assert!(content.contains("Balance b/f") && content.contains("2026-04-05"));
    assert!(!content.contains("2026-05-05") && !content.contains("2026-01-05"));
}

#[test]
fn statement_filter_finds_pf_numbers_and_flags_hidden_selections() {
    let mut harness = harness(sample());
    menu(&mut harness, "Reports", "Statements…");
    harness.get_by_label_contains("PF1001  ·").click();
    harness.run();
    let input = egui::accesskit::Role::TextInput;
    harness.get_all_by_role(input).min_by_key(|n| n.rect().width() as i32).unwrap().focus();
    harness.run();
    harness.get_all_by_role(input).min_by_key(|n| n.rect().width() as i32).unwrap().type_text("pf1003");
    harness.run();
    harness.get_by_label_contains("PF1003  ·");
    harness.get_by_label("1 selected outside this filter will also be included.");
    harness.get_by_label("Select Shown").click();
    harness.run();
    harness.get_by_label("2 selected");
}

// ------------------------------------------------------------------ tools

#[test]
fn office_menus_hide_payroll_and_the_member_portal() {
    let mut harness = harness(sample());
    for (name, visible, hidden) in [
        ("Operations", "Ledger Grid (bulk edit)…", "Payroll and month-end close…"),
        ("Tools", "Settings…", "Member portal…"),
    ] {
        harness.get_by_label(name).click();
        harness.run();
        harness.get_by_label_contains(visible);
        assert!(harness.query_by_label_contains(hidden).is_none());
        harness.key_press(egui::Key::Escape);
        harness.run();
    }
}

#[test]
fn cents_setting_refreshes_balances_and_survives_reopening_settings() {
    use loanmaster_core::money::MoneyMode;

    let mut harness = harness(sample());
    let ann = member_id(&harness, "ANN WANJIRU");
    let saved = |h: &Harness<'_, LoanMasterApp>| h.state().workspace.as_ref().unwrap().journal.settings().money_mode();
    assert_eq!(saved(&harness), MoneyMode::WholeShillings);
    menu(&mut harness, "Tools", "Settings…");
    harness.get_by_label("Allow cents (2 decimal places)").click();
    harness.run();
    shot(&mut harness, "cents_settings");
    harness.get_by_label("Save").click();
    harness.run();
    assert_eq!(saved(&harness), MoneyMode::Cents);
    harness.get_by_label("202,500.00");
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "1000.25");
    assert!(harness.get_all_by_label("1,000.25").count() >= 2, "the cell and its total show cents");
    harness.get_by_label("Save Changes").click();
    harness.run();
    assert_eq!(savings(&harness, "ANN WANJIRU"), 23_500.25);
    shot(&mut harness, "cents_grid");
    harness.state_mut().workspace.as_mut().unwrap().open_member(ann);
    harness.run();
    harness.get_by_label("23,500.25");
    harness.get_by_label_contains("Instalment 5,750.00");
    shot(&mut harness, "cents_member");
    menu(&mut harness, "Tools", "Settings…");
    harness.get_by_label("Allow cents (2 decimal places)").click();
    harness.run();
    harness.get_by_label("Save").click();
    harness.run();
    assert_eq!(saved(&harness), MoneyMode::WholeShillings);
    harness.get_by_label("23,500");
    assert_eq!(savings(&harness, "ANN WANJIRU"), 23_500.25);
}

#[test]
fn cents_loan_preview_matches_the_issued_instalment() {
    let journal = sample();
    journal.settings().set(loanmaster_core::db::settings::USE_CENTS, "true").unwrap();
    let mut harness = harness(journal);
    let id = open_member(&mut harness, "DAVID KIPROP");
    let crate::workspace::Screen::Member(member) = &mut harness.state_mut().workspace.as_mut().unwrap().screen else { unreachable!() };
    member.new_loan.principal = "1,000.50".into();
    member.new_loan.months = "4".into();
    member.new_loan.rate = "0".into();
    harness.run();
    harness.get_by_label_contains("250.13 a month");
    harness.get_by_label("Issue Loan").click();
    harness.run();
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    let loan = journal.loans().by_ref(id, "L-001").unwrap().unwrap();
    assert_eq!((loan.principal, loan.installment), (1000.50, 250.13));
    harness.get_by_label_contains("Instalment 250.13");
}

#[test]
fn settings_are_saved_to_the_journal() {
    let mut harness = harness(sample());
    menu(&mut harness, "Tools", "Settings…");
    shot(&mut harness, "settings");
    let name = || (egui::accesskit::Role::TextInput, "Organization name");
    harness.get_by_role_and_label(name().0, name().1).focus();
    harness.run();
    harness.key_combination_modifiers(egui::Modifiers::COMMAND, &[egui::Key::A]);
    harness.get_by_role_and_label(name().0, name().1).type_text("Umoja Staff Sacco");
    harness.run();
    harness.get_by_label("Save").click();
    harness.run();
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    assert_eq!(journal.settings().org_name(), "Umoja Staff Sacco");
    assert_eq!(journal.settings().default_interest_rate(), 0.15, "untouched values are kept");
    harness.get_by_label("Umoja Staff Sacco");
}

#[test]
fn an_impossible_interest_rate_is_not_saved() {
    let mut harness = harness(sample());
    menu(&mut harness, "Tools", "Settings…");
    let rate = || (egui::accesskit::Role::TextInput, "Loan interest rate");
    harness.get_by_role_and_label(rate().0, rate().1).focus();
    harness.run();
    harness.key_combination_modifiers(egui::Modifiers::COMMAND, &[egui::Key::A]);
    harness.get_by_role_and_label(rate().0, rate().1).type_text("150");
    harness.run();
    harness.get_by_label("Save").click();
    harness.run();
    harness.get_by_label("The interest rate must be a percentage from 0 to 100.");
    assert_eq!(harness.state().workspace.as_ref().unwrap().journal.settings().default_interest_rate(), 0.15);
}

#[test]
fn the_activity_log_lists_what_changed() {
    let mut harness = harness(sample());
    menu(&mut harness, "Tools", "Activity Log…");
    harness.get_by_label_contains("create, update and delete events");
    shot(&mut harness, "activity_log");
}

#[test]
fn a_backup_is_restored_after_asking() {
    use loanmaster_core::OpenOptions;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("journal.db");
    sample().backup_to(&path).unwrap();
    // Opening takes the backup; a member added afterwards is not in it.
    let journal = Journal::open(&path, OpenOptions { backup_on_open: true }).unwrap();
    membership::add(&journal, &MemberDetails { name: "NEW MEMBER".into(), ..Default::default() }).unwrap();
    let mut harness = harness(journal);
    menu(&mut harness, "Tools", "Restore From Backup…");
    shot(&mut harness, "restore");
    harness.get_by_label_contains("journal.20").click();
    harness.run();
    harness.get_by_label_contains("Contains 10 members");
    harness.get_by_label("Restore Selected").click();
    harness.run();
    harness.get_by_label("Restore Journal");
    harness.get_by_label("Restore").click();
    harness.run();
    harness.get_by_label("Restored");
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    assert_eq!(journal.members().all().unwrap().len(), 10);
    assert_eq!(journal.available_backups().len(), 2, "the state before restoring was kept");
}

#[test]
fn clicking_a_members_row_selects_them() {
    let mut harness = harness(sample());
    harness.get_by_label("PETER MWANGI").click();
    harness.run();
    let peter = member_id(&harness, "PETER MWANGI");
    assert_eq!(harness.state().workspace.as_ref().unwrap().dashboard.selected, Some(peter));
}

// ---------------------------------------------------------------- imports

fn member_count(harness: &Harness<'_, LoanMasterApp>) -> usize {
    harness.state().workspace.as_ref().unwrap().journal.members().all().unwrap().len()
}

#[test]
fn members_come_in_from_another_journal_and_the_import_can_be_undone() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("branch.db");
    {
        let branch = Journal::open(&path, loanmaster_core::OpenOptions::default()).unwrap();
        for name in ["ANN WANJIRU", "Mary Njeri", "ZAWADI ACHIENG"] {
            let id = membership::add(&branch, &MemberDetails { name: name.into(), ..Default::default() }).unwrap();
            funds::post(&branch, Posting::new(Fund::Savings, id, "2026-02-05", "Deposit", 1000.0, "")).unwrap();
        }
        branch.close();
    }
    let mut harness = harness(sample());
    menu(&mut harness, "File", "Import From Another Journal (.db)…");
    crate::dialogs::files::ask::answer(&path);
    harness.get_by_label("Select Database File…").click();
    harness.run();
    harness.get_by_label("Savings history").click();
    harness.run();
    harness.get_by_label("Choose Members ›").click();
    harness.run();
    harness.get_by_label("3 selected");
    harness.get_by_label("Preview ›").click();
    harness.run();
    // Ann's name matches exactly and merges; Mary's differs in case, so the
    // user is asked; Zawadi is new.
    harness.get_by_label_contains("1 member(s) resemble someone already on record");
    shot(&mut harness, "import_preview");
    harness.get_by_label("Start Import").click();
    harness.run();
    harness.get_by_label("Import Complete");
    assert_eq!(member_count(&harness), 11, "Zawadi is new; Ann and Mary merged");
    assert_eq!(savings(&harness, "ANN WANJIRU"), 23_500.0);

    harness.get_by_label("OK").click();
    harness.run();
    menu(&mut harness, "File", "Import History…");
    harness.get_by_label("Ind: 1 | Sav: 3").click();
    harness.run();
    shot(&mut harness, "import_history");
    harness.get_by_label("Undo Selected Import").click();
    harness.run();
    // The question's heading, then its button.
    harness.get_all_by_label("Undo Import").last().unwrap().click();
    harness.run();
    harness.get_by_label("Import Undone");
    assert_eq!(member_count(&harness), 10);
    assert_eq!(savings(&harness, "ANN WANJIRU"), 22_500.0, "the deposit added to Ann went with the import");
}

#[test]
fn a_roster_spreadsheet_updates_and_adds_members() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("roster.xlsx");
    let mut book = rust_xlsxwriter::Workbook::new();
    let sheet = book.add_worksheet();
    for (row, cells) in [["Name", "PF No", "Phone"], ["Ann Wanjiru", "PF1001", "0711 000 001"], ["Zuberi Hamisi", "PF2001", "0711 000 002"]].iter().enumerate() {
        for (col, text) in cells.iter().enumerate() {
            sheet.write_string(row as u32, col as u16, *text).unwrap();
        }
    }
    book.save(&path).unwrap();

    let mut harness = harness(sample());
    menu(&mut harness, "File", "Import From Excel (.xlsx)…");
    crate::dialogs::files::ask::answer(&path);
    harness.get_by_label("Select Excel File…").click();
    harness.run();
    harness.get_by_label_contains("A roster sheet, 2 row(s)");
    harness.get_by_label("Preview").click();
    harness.run();
    harness.get_by_label_contains("2 row(s) — 1 update, 1 new");
    shot(&mut harness, "excel_import");
    harness.get_by_label("Import").click();
    harness.run();
    harness.get_by_label("Confirm Import");
    harness.get_all_by_label("Import").last().unwrap().click();
    harness.run();
    harness.get_by_label("Import Complete");
    assert_eq!(member_count(&harness), 11);
    let ann = member_id(&harness, "ANN WANJIRU");
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    assert_eq!(journal.members().get(ann).unwrap().unwrap().phone, "0711000001");
}

// ------------------------------------------------------------------ smoke

/// Every screen over a real journal, to catch what a small sample cannot.
/// Point `LOANMASTER_SMOKE` at a *copy* of a journal and run with
/// `cargo test --release -p loanmaster -- --ignored smoke`. It takes no
/// screenshots: they would hold the members' data.
#[test]
#[ignore = "needs LOANMASTER_SMOKE=<a copy of a journal>"]
fn smoke_every_screen_over_a_real_journal() {
    use crate::screens::grid::Tab as GridTab;
    use crate::screens::member::Tab;
    use crate::workspace::Screen;
    let Some(path) = std::env::var_os("LOANMASTER_SMOKE") else { return };
    let journal = Journal::open(&path, loanmaster_core::OpenOptions::default()).unwrap();
    let ids: Vec<i64> = journal.members().all().unwrap().iter().map(|m| m.id).collect();
    let mut harness = harness(journal);
    let timed = |what: &str, started: std::time::Instant| eprintln!("{what}: {:.2?}", started.elapsed());

    let started = std::time::Instant::now();
    for id in &ids {
        harness.state_mut().workspace.as_mut().unwrap().open_member(*id);
        harness.run();
        for tab in [Tab::Fund(Fund::Savings), Tab::Fund(Fund::Christmas), Tab::Fund(Fund::Benevolent)] {
            if let Screen::Member(member) = &mut harness.state_mut().workspace.as_mut().unwrap().screen {
                member.tab = tab;
            }
            harness.run();
        }
    }
    timed(&format!("{} members' ledgers, every tab", ids.len()), started);

    let started = std::time::Instant::now();
    harness.state_mut().workspace.as_mut().unwrap().open_grid();
    harness.run();
    for tab in [GridTab::Savings, GridTab::Christmas, GridTab::Benevolent, GridTab::Loans] {
        if let Screen::Grid(grid) = &mut harness.state_mut().workspace.as_mut().unwrap().screen {
            grid.tab = tab;
        }
        harness.run();
        harness.get_by_label("Fill Forward…").click();
        harness.run();
        // The proposal, or the note that there is nothing to fill.
        let close = if harness.query_by_label("Stage Them").is_some() { "Cancel" } else { "Close" };
        harness.get_by_label(close).click();
        harness.run();
    }
    timed("the grid's four tabs with Fill Forward", started);

    let started = std::time::Instant::now();
    harness.state_mut().workspace.as_mut().unwrap().screen = Screen::Dashboard;
    harness.run();
    for (menu_name, item) in [
        ("Reports", "Loan (Quarterly) Report…"),
        ("Reports", "Savings / Shares Report…"),
        ("Reports", "Christmas Report…"),
        ("Reports", "Benevolent Report…"),
        ("Reports", "Loans in Arrears…"),
        ("Reports", "Members List (Excel / PDF)…"),
        ("Reports", "Statements…"),
        ("Tools", "Activity Log…"),
    ] {
        menu(&mut harness, menu_name, item);
        // A window may answer with a notice instead ("Nothing is in
        // arrears"), which would hold the next menu shut.
        let app = harness.state_mut();
        app.notices.clear();
        app.workspace.as_mut().unwrap().dialogs.clear();
        harness.run();
    }
    timed("every report and tool window", started);
}

// ---------------------------------------------------------------- leaving

fn status_of(harness: &Harness<'_, LoanMasterApp>, name: &str) -> String {
    let id = member_id(harness, name);
    harness.state().workspace.as_ref().unwrap().journal.members().get(id).unwrap().unwrap().employment_status
}

fn christmas(harness: &Harness<'_, LoanMasterApp>, name: &str) -> f64 {
    let id = member_id(harness, name);
    harness.state().workspace.as_ref().unwrap().journal.funds().balance(Fund::Christmas, id).unwrap()
}

#[test]
fn a_member_leaving_says_how_and_is_paid_out() {
    let mut harness = harness(sample());
    let peter = member_id(&harness, "PETER MWANGI");
    let journal = &harness.state().workspace.as_ref().unwrap().journal;
    funds::post(journal, Posting::new(Fund::Christmas, peter, "2026-02-05", "Deposit", 1000.0, "")).unwrap();
    harness.get_by_label("PETER MWANGI").click_secondary();
    harness.run();
    harness.get_by_label("Retire or Leave…").click();
    harness.run();
    harness.get_by_label("Resigned").click();
    harness.run();
    harness.get_by_label_contains("savings of 22,500 and Christmas savings of 1,000 are paid out in full that day, noted “Resignation withdrawal”");
    shot(&mut harness, "leave");
    harness.get_by_label("Confirm").click();
    harness.run();
    assert_eq!(status_of(&harness, "PETER MWANGI"), "Resigned");
    assert_eq!((savings(&harness, "PETER MWANGI"), christmas(&harness, "PETER MWANGI")), (0.0, 0.0));
}

#[test]
fn the_form_warns_before_a_status_change_pays_a_member_out() {
    let mut harness = harness(sample());
    let ann = member_id(&harness, "ANN WANJIRU");
    let form = {
        let journal = &harness.state().workspace.as_ref().unwrap().journal;
        crate::dialogs::member::MemberForm::edit(journal, ann).unwrap()
    };
    harness.state_mut().workspace.as_mut().unwrap().dialogs.push(form.into());
    harness.run();
    harness.get_by_role(egui::accesskit::Role::ComboBox).click();
    harness.run();
    harness.get_by_label("Deceased").click();
    harness.run();
    harness.get_by_label_contains("pays out their savings of 22,500 in full");
    harness.get_by_label("Save and Pay Out").click();
    harness.run();
    assert_eq!(status_of(&harness, "ANN WANJIRU"), "Deceased");
    assert_eq!(savings(&harness, "ANN WANJIRU"), 0.0);
}

// --------------------------------------------------------------- keyboard

fn reinstate_samuel(harness: &mut Harness<'_, LoanMasterApp>) {
    harness.get_by_label("SAMUEL KARIUKI").click_secondary();
    harness.run();
    harness.get_by_label("Reinstate…").click();
    harness.run();
    // The question is in front from the next frame.
    harness.run();
}

#[test]
fn enter_answers_yes() {
    let mut harness = harness(sample());
    reinstate_samuel(&mut harness);
    harness.key_press(egui::Key::Enter);
    harness.run();
    assert_eq!(status_of(&harness, "SAMUEL KARIUKI"), "Active");
}

#[test]
fn tab_to_cancel_then_enter_cancels() {
    let mut harness = harness(sample());
    reinstate_samuel(&mut harness);
    for _ in 0..2 {
        harness.key_press(egui::Key::Tab);
        harness.run();
    }
    harness.key_press(egui::Key::Enter);
    harness.run();
    assert_eq!(status_of(&harness, "SAMUEL KARIUKI"), "Retired");
    assert!(harness.query_by_label("Reinstate Member").is_none(), "the question closed");
}

#[test]
fn a_held_down_enter_answers_nothing() {
    let mut harness = harness(sample());
    // Enter goes down before the question opens and stays down: the key's
    // repeats must not answer it.
    harness.key_down(egui::Key::Enter);
    harness.run();
    reinstate_samuel(&mut harness);
    harness.event(egui::Event::Key { key: egui::Key::Enter, physical_key: None, pressed: true, repeat: true, modifiers: egui::Modifiers::NONE });
    harness.run();
    assert_eq!(status_of(&harness, "SAMUEL KARIUKI"), "Retired");
    harness.get_by_label("Reinstate Member");
    harness.key_up(egui::Key::Enter);
    harness.run();
}

#[test]
fn enter_goes_to_the_dialog_in_front_only() {
    let mut harness = harness(sample());
    menu(&mut harness, "Tools", "Settings…");
    harness.state_mut().notices.push(crate::app::Notice::info("Note", "Something to read."));
    harness.run();
    harness.run();
    harness.key_press(egui::Key::Enter);
    harness.run();
    assert!(harness.state().notices.is_empty(), "the note was answered");
    assert_eq!(harness.state().workspace.as_ref().unwrap().dialogs.len(), 1, "Settings stayed open, unsaved");
}

#[test]
fn escape_closes_a_window() {
    let mut harness = harness(sample());
    menu(&mut harness, "Reports", "Members List (Excel / PDF)…");
    harness.run();
    harness.key_press(egui::Key::Escape);
    harness.run();
    assert!(harness.state().workspace.as_ref().unwrap().dialogs.is_empty());
}

#[test]
fn enter_saves_unsaved_grid_changes_on_the_way_out() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "3000");
    harness.get_by_label("⬅ Dashboard").click();
    harness.run();
    harness.run();
    harness.get_by_label("Unsaved Changes");
    harness.key_press(egui::Key::Enter);
    harness.run();
    assert!(!on_grid(&harness));
    assert_eq!(savings(&harness, "ANN WANJIRU"), 25_500.0);
}

#[test]
fn enter_in_a_filter_box_only_finishes_the_typing() {
    let mut harness = harness(sample());
    menu(&mut harness, "Reports", "Statements…");
    // With members ticked, Generate would go ahead — if Enter pressed it.
    harness.get_by_label("Select All").click();
    harness.run();
    // The window's filter box: narrower than the dashboard's search behind it.
    harness.get_all_by_role(egui::accesskit::Role::TextInput).min_by_key(|n| n.rect().width() as i32).unwrap().focus();
    harness.run();
    harness.get_all_by_role(egui::accesskit::Role::TextInput).min_by_key(|n| n.rect().width() as i32).unwrap().type_text("ann");
    harness.run();
    // Were Enter to press Generate, the folder question would take the
    // answer queued here and the window would close.
    crate::dialogs::files::ask::answer(std::env::temp_dir());
    harness.key_press(egui::Key::Enter);
    harness.run();
    assert_eq!(harness.state().workspace.as_ref().unwrap().dialogs.len(), 1, "Statements is still open");
    assert!(harness.state().workspace.as_ref().unwrap().task.is_none());
}

#[test]
fn opening_a_ledger_from_arrears_protects_unsaved_grid_changes() {
    let mut harness = harness(sample());
    let grace = member_id(&harness, "GRACE ACHIENG");
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "3000");

    // A simulated click uses three 250 ms frames. Allow two in succession.
    harness.ctx.options_mut(|o| o.input_options.max_double_click_delay = 1.0);
    let open_from_arrears = |harness: &mut Harness<'_, LoanMasterApp>| {
        menu(harness, "Reports", "Loans in Arrears…");
        let due = harness.get_by_label("2026-07-01");
        due.click();
        due.click();
        harness.run();
        harness.get_by_label_contains("Save them before you open a member's ledger?");
    };
    open_from_arrears(&mut harness);
    harness.get_by_label("Cancel").click();
    harness.run();
    assert!(on_grid(&harness));
    harness.get_by_label_contains("1 unsaved change(s).");
    assert_eq!(savings(&harness, "ANN WANJIRU"), 22_500.0);

    open_from_arrears(&mut harness);
    harness.key_press(egui::Key::Enter);
    harness.run();
    assert_eq!(savings(&harness, "ANN WANJIRU"), 25_500.0);
    assert!(matches!(&harness.state().workspace.as_ref().unwrap().screen, crate::workspace::Screen::Member(member) if member.id == grace));
}

fn confirm_empty_backup(harness: &mut Harness<'_, LoanMasterApp>) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("empty.db");
    Journal::open_in_memory().unwrap().backup_to(&path).unwrap();
    harness.state_mut().workspace.as_mut().unwrap().dialogs.push(crate::dialogs::restore::Restore::default().into());
    harness.run();
    crate::dialogs::files::ask::answer(&path);
    harness.get_by_label("Choose a File…").click();
    harness.run();
    harness.get_by_label("Restore Journal");
    harness.get_by_label("Restore").click();
    harness.run();
}

#[test]
fn restore_rechecks_for_unsaved_grid_changes_after_the_picker_opens() {
    let mut harness = harness(sample());
    open_grid(&mut harness);
    type_into(&mut harness, "ANN WANJIRU, Oct 2026", "3000");
    // Simulate a picker left open before the grid edits were staged.
    confirm_empty_backup(&mut harness);
    harness.get_by_label_contains("Save or discard them before restoring.");
    assert!(on_grid(&harness));
    assert!(harness.state().workspace.as_ref().unwrap().unsaved().is_some());
    assert_eq!(member_count(&harness), 10);
}

#[test]
fn restoring_clears_dialogs_and_selection_from_the_previous_journal() {
    let mut harness = harness(sample());
    open_member(&mut harness, "PETER MWANGI");
    harness.state_mut().workspace.as_mut().unwrap().dashboard.search = "PF1002".into();
    menu(&mut harness, "Tools", "Activity Log…");
    assert_eq!(harness.state().workspace.as_ref().unwrap().dialogs.len(), 1);
    confirm_empty_backup(&mut harness);
    harness.get_by_label("Restored");
    let ws = harness.state().workspace.as_ref().unwrap();
    assert!(matches!(ws.screen, crate::workspace::Screen::Dashboard));
    assert!(ws.dialogs.is_empty());
    assert!(ws.dashboard.search.is_empty());
    assert_eq!(ws.dashboard.selected, None);
    assert_eq!(member_count(&harness), 0);
}

#[test]
fn unreadable_balances_hide_stale_data_until_retry() {
    let mut harness = harness(sample());
    let ann = member_id(&harness, "ANN WANJIRU");
    let ws = harness.state_mut().workspace.as_mut().unwrap();
    // Individual rows still read, but the aggregate no longer has amount_cents.
    ws.journal.conn().execute_batch("CREATE TEMP VIEW posted_savings AS SELECT * FROM main.savings").unwrap();
    assert!(crate::screens::member::load(&ws.journal, ann).is_err());
    ws.changed();
    harness.run();
    harness.get_by_label_contains("The journal could not be read.");
    assert!(harness.query_by_label("ANN WANJIRU").is_none());
    harness.state().workspace.as_ref().unwrap().journal.conn().execute_batch("DROP VIEW temp.posted_savings").unwrap();
    harness.get_by_label("Retry").click();
    harness.run();
    harness.get_by_label("ANN WANJIRU");
    assert!(harness.query_by_label("Retry").is_none());
}

#[test]
fn the_smallest_window_keeps_balances_and_statement_buttons_visible() {
    let mut harness = harness(sample());
    harness.set_size(egui::vec2(960.0, 600.0));
    harness.run();
    harness.get_by_label("GRACE ACHIENG").click();
    harness.run();
    shot(&mut harness, "dashboard_small");
    let savings = harness.get_by_label("Savings").rect();
    assert!(savings.right() <= 960.0, "Savings header at {savings:?}");
    harness.get_by_label("Open Ledger").click();
    harness.run();
    harness.get_by_label("Statement…");
    shot(&mut harness, "member_small");
    let overdue = harness.get_by_label_contains("OVERDUE SINCE").rect();
    let details = harness.get_by_label_contains("Instalment 5,750").rect();
    assert!(!overdue.intersects(details), "Overdue badge {overdue:?} overlaps the loan summary {details:?}");
    harness.get_by_label("Statement…").click();
    harness.run();
    harness.get_by_label("Financial period");
    let action = harness.get_by_label("Save and open…").rect();
    assert!(action.right() <= 960.0 && action.bottom() <= 600.0);
    shot(&mut harness, "statement_small");
}

#[test]
fn batch_draft_subjects_use_the_selected_financial_month() {
    use base64::{Engine as _, engine::general_purpose::STANDARD};
    let journal = sample();
    journal.set_today(loanmaster_core::dates::parse("2026-03-18").unwrap());
    let members = journal.members().all().unwrap();
    for person in &members[..2] {
        let address = format!("member{}@example.invalid", person.id);
        journal.conn().execute("UPDATE individuals SET email=?1 WHERE id=?2", (&address, person.id)).unwrap();
    }
    let mut harness = harness(journal);
    menu(&mut harness, "Reports", "Statements…");
    for person in &members[..2] {
        harness.get_by_label_contains(&format!("{}  ·", person.pf_no)).click();
        harness.run();
    }
    harness.get_all_by_role(egui::accesskit::Role::ComboBox).nth(1).unwrap().click();
    harness.run();
    harness.get_by_label("February 2026").click();
    harness.run();
    harness.get_by_label("Covers 1 Feb 2026 to 28 Feb 2026");
    harness.get_by_label("Email drafts").click();
    harness.run();
    let dir = tempfile::tempdir().unwrap();
    crate::dialogs::files::ask::answer(dir.path());
    harness.get_by_label("Generate…").click();
    harness.step();
    finish_task(&mut harness);
    let subject = STANDARD.encode("Member statement, 2026-02-01 to 2026-02-28");
    for person in &members[..2] {
        let message = std::fs::read_to_string(dir.path().join(format!("Statement-{}.eml", person.id))).unwrap();
        assert!(message.contains(&format!("To: member{}@example.invalid", person.id)));
        assert!(message.contains(&format!("Subject: =?UTF-8?B?{subject}?=")));
        assert!(message.contains("Content-Type: application/pdf"));
    }
}
