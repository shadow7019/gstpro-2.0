"""Real browser workflows on a disposable authenticated server. Run from repo root."""
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from playwright.sync_api import sync_playwright
from backend.access import provision

URL = "http://127.0.0.1:8001"
GSTIN = "29ABCDE1234F1Z1"
SUPPLIER = "29ABCDE1234G1Z1"
failures = []
results = []


def test_ui(page, password, folder):
    page.set_default_timeout(3500)
    page.on("pageerror", lambda exc: (print("JS", str(exc), flush=True), failures.append("browser: " + str(exc))))
    def response_received(response):
        if response.status >= 400 and not (response.status == 503 and response.url.endswith(("/generate-irn", "/ewaybill/generate"))):
            print("Unexpected", response.status, response.url, flush=True)
            failures.append(str(response.status) + " " + response.url)
    page.on("response", response_received)

    def go(route):
        page.goto(URL + route)
        page.locator("main").wait_for()
        page.wait_for_timeout(250)

    def fill(**values):
        for key, value in values.items():
            page.locator("#" + key).first.fill(str(value))

    def button(label):
        return page.get_by_role("button", name=label, exact=True).last

    def tab(label):
        page.get_by_role("tab", name=label, exact=True).first.click()
        page.wait_for_timeout(150)

    def select(label, choice):
        button_or_select = page.get_by_role("combobox").filter(has_text=label).first
        button_or_select.click()
        option = page.get_by_role("option", name=re.compile(choice, re.I)).first
        option.focus()
        page.keyboard.press("Enter")

    def submit(label, endpoint, status=200):
        with page.expect_response(lambda r: r.request.method in ("POST", "PATCH", "DELETE") and endpoint in r.url) as outcome:
            button(label).click()
        response = outcome.value
        print(response.status,endpoint,flush=True)
        assert response.status == status, (response.status, response.text()[:250])
        page.wait_for_timeout(170)
        if endpoint in ("/api/income", "/api/expenses", "/tax-advice", "/calendar", "/itr/calculate",
                        "/gst/gstr", "/bank/reconcile", "/itc-reversal/calculate", "/import-export/start"):
            return response.json()
        return {}

    def download(label):
        with page.expect_download() as info:
            button(label).click()
        data = info.value.path().read_bytes()
        assert data
        return data

    page.goto(URL)
    page.locator('[name=username]').fill("demo")
    page.locator('[name=password]').fill(password)
    button("Sign in").click()
    page.wait_for_url("**/dashboard")
    page.locator("main").wait_for()
    today = page.evaluate("new Date().toISOString().slice(0,10)")
    year, month = today[:4], today[5:7]
    invoice_day = today[8:] + "-" + month + "-" + year

    def income():
        go("/income")
        fill(income_description="Service sale", income_amount=100, income_invoice="S1", client="Buyer")
        assert submit("Add Income", "/api/income")["gst_calculation"]["total_amount"] == 118
        page.reload()
        page.get_by_text("Service sale", exact=True).first.wait_for()

    def expenses():
        go("/expenses")
        fill(description="Workstation", amount=200, vendor="Seller", invoice="P1")
        page.locator("#vendor-gstin").fill(SUPPLIER)
        select("Select category", "equipment")
        row = submit("Add Expense", "/api/expenses")
        assert row["gst_calculation"]["total_amount"] == 236
        page.reload()
        page.get_by_text("Workstation", exact=True).first.wait_for()

    def dashboard():
        go("/dashboard")
        page.get_by_text("Service sale", exact=True).first.wait_for()
        page.get_by_text("Workstation", exact=True).first.wait_for()

    def reports():
        go("/reports")
        for label in ("Monthly Trends", "Category Breakdown", "Compliance", "GST Summary"):
            tab(label)
        download("Export Reports")

    def advice():
        go("/tax-advisor")
        fill(tax_query="What is my GST summary?")
        assert submit("Get Tax Guidance", "/tax-advice")["advice"]
        page.reload()
        page.get_by_text(re.compile("What is my GST summary")).first.wait_for()

    def calendar():
        go("/compliance/calendar")
        events = submit("Generate Calendar", "/calendar")["events"]
        assert len(events) > 30
        again = submit("Regenerate", "/calendar")["events"]
        assert {row["id"] for row in events} == {row["id"] for row in again}
        tab("All Events")

    def itr():
        go("/compliance/itr")
        fill(pan="ABCDE1234F", name="Demo Person", dob="1990-02-01", mobile="9000000000",
             email="sample@example.invalid", address="Lake Road", city="Bengaluru", pincode="560001")
        assert submit("Calculate Tax & Generate ITR", "/itr/calculate")["json_data"]["assessment_year"] == "2026-27"

    def gst():
        go("/compliance/gst")
        for label, key in [("GSTR-1","gstin"), ("GSTR-3B","gstin3b"), ("GSTR-9","gstin9")]:
            tab(label)
            fill(**{key: GSTIN})
            row = submit("Generate " + label, "/gst/gstr")
            assert row["status"] == "draft"
        tab("History")
        page.get_by_text(GSTIN, exact=True).first.wait_for()

    def tds():
        go("/compliance/tds")
        fill(tan="ABCD12345E")
        for name, value in [("ABCDE1234F","ABCDE1234F"), ("Deductee Name","Consultant"), ("0.00","10000"), ("Auto-calc","1000")]:
            page.get_by_placeholder(name, exact=True).first.fill(value)
        for field in page.locator('main input[type=date]').all():
            field.fill(today)
        download("Download JSON")
        submit("Generate TDS Return", "/tds/return")
        tab("History")

    def supplier():
        go("/compliance/gstr2a")
        fill(gstin=GSTIN)
        doc = {"b2b":[{"ctin":SUPPLIER,"inv":[{"inum":"P1","idt":invoice_day,"val":236,
               "itms":[{"itc_avl":"Y","itm_det":{"txval":200,"camt":18,"samt":18}}]}]}]}
        for kind in ["2A","2B"]:
            key = "gstr" + kind.lower()
            page.locator("#"+key+"-file").set_input_files(dict(name=key+".json",mimeType="application/json",buffer=json.dumps(doc).encode()))
            submit("Upload GSTR-"+kind, "/"+key+"/upload")
        tab("Results")
        page.get_by_text(re.compile("Matched")).first.wait_for()
        tab("History")

    def registration(invoice):
        go("/compliance/einvoice" if invoice else "/compliance/ewaybill")
        if invoice:
            fill(supp_gstin=GSTIN, supp_name="Seller", supp_addr1="Road", supp_place="City",
                 supp_pincode="560001", buyer_name="Buyer", buyer_addr1="Road", buyer_place="City", buyer_pincode="560002")
        else:
            fill(from_gstin=GSTIN, from_trd_name="Seller", from_addr1="Road", from_place="City", from_pincode="560001",
                 to_gstin=SUPPLIER, to_trd_name="Buyer", to_addr1="Road", to_place="City", to_pincode="560002",
                 distance=14, vehicle_no="KA01AB1234", gstin=GSTIN)
        fill(doc_num="D1")
        for _ in range(2):
            select("Select state", "^29")
        button("Add Item").click()
        inputs = page.locator("main tbody tr").first.locator("input")
        inputs.nth(0).fill("Product")
        inputs.nth(1).fill("8471")
        numbers = page.locator("main tbody tr").first.locator("input[type=number]")
        if numbers.count() >= 2:
            numbers.nth(0).fill("1")
            numbers.nth(1).fill("100")
        download("Download JSON")
        submit("Generate IRN" if invoice else "Generate E-Way Bill", "/generate", 503)
        tab("IRN History" if invoice else "E-Way Bill History")

    def documents():
        go("/compliance/attachments")
        fill(transaction_id="P1",description="Attachment")
        page.locator("#attachment-file").set_input_files(dict(name="receipt.json",mimeType="application/json",buffer=b'{"ref":"P1"}'))
        submit("Upload Document","/attachments/upload")
        tab("Browse Attachments")
        page.get_by_text("receipt.json").wait_for()

    def entities():
        go("/compliance/entities")
        tab("Add Entity")
        fill(name="Ledger Ltd", gstin=GSTIN, pan="ABCDE1234F", address="Road", city="Bengaluru", pincode="560001", phone="9000000000", email="owner@example.invalid")
        select("Select state","Karnataka")
        submit("Create Entity","/entities")
        tab("CA Access")
        fill(ca_name="Reviewer",ca_email="review@example.invalid")
        select("Select entity","Ledger Ltd")
        submit("Invite CA","/ca/invite")

    def bank():
        go("/compliance/bank")
        fill(bank_name="Example", account_name="Sample", account_number="1234567890", ifsc="ABCD0123456")
        submit("Add Bank Account","/bank/accounts")
        tab("Import Statement")
        csv = "Date,Description,Debit,Credit\n"+today+",Service sale,,118\n"
        page.locator("#statement-file").set_input_files(dict(name="test.csv",mimeType="text/csv",buffer=csv.encode()))
        submit("Import Statement","/bank/import-statement")
        tab("Reconcile")
        assert len(submit("Auto-Reconcile","/bank/reconcile")["matches"]) == 1
        tab("Matches")
        submit("Undo match", "/bank/matches/")
        tab("Reconcile")
        assert len(submit("Auto-Reconcile","/bank/reconcile")["matches"]) == 1

    def audit():
        go("/compliance/audit")
        assert b"income" in download("Export CSV")

    def itc():
        go("/compliance/itc-reversal")
        select("Select month", "April")
        fill(supplier_gstin=SUPPLIER,invoice_number="P1",invoice_date="2024-04-01",reason="Unpaid",gst_paid=36)
        assert submit("Calculate Reversal","/itc-reversal/calculate")["total_itc_reversed"] == 36
        tab("Reversal Records")

    def refund():
        go("/compliance/refund")
        fill(gstin=GSTIN,period=month+year,claim_amount=100,refund_reason="Review",bank_name="Example",
             account_number="1234567890",ifsc="ABCD0123456",account_holder="Sample")
        submit("Save Draft","/refund/apply")
        tab("Track Applications")

    def lut():
        go("/compliance/lut-bond")
        fill(gstin=GSTIN)
        submit("Create LUT","/lut-bond/create")
        tab("Records")

    def transfer():
        go("/compliance/import-export")
        data = download("Download drafts")
        assert len(json.loads(data)) == 3
        page.locator("main input[type=file]").set_input_files(dict(name="drafts.json",mimeType="application/json",buffer=data))
        assert submit("Restore drafts","/import-export/start")["count"] == 3
        tab("History")

    def reviews():
        go("/compliance/gst")
        tab("Reviews")
        submit("Schedule review", "/api/reviews")
        submit("Review now", "/run")
        page.get_by_text(re.compile("issues / Unfiled")).first.wait_for()
        assert json.loads(download("Save history"))["jobs"]
        submit("Stop review", "/api/reviews/")

    workflows = dict(income=income, expenses=expenses, dashboard=dashboard, reports=reports, advice=advice,
                     calendar=calendar, itr=itr, gst=gst, tds=tds, supplier=supplier,
                     invoice=lambda:registration(True), transport=lambda:registration(False),
                     documents=documents, entities=entities, bank=bank, audit=audit,
                     itc=itc, refund=refund, lut=lut, transfer=transfer, reviews=reviews)
    for name, workflow in workflows.items():
        if os.getenv("E2E_ONLY") and name not in os.environ["E2E_ONLY"].split(","):
            continue
        try:
            print("RUN", name, flush=True)
            workflow()
            results.append(name)
            print("PASS", name, flush=True)
        except Exception as exc:
            failures.append(name)
            print("FAIL",name,str(exc)[:350],page.locator("body").inner_text()[-180:].encode("ascii","ignore"), flush=True)
    button("Sign out").click()
    button("Sign in").wait_for()


def main():
    if not Path("frontend/dist/index.html").is_file():
        raise SystemExit("Build the frontend first")
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 8001))
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        password = secrets.token_urlsafe(25)
        registry = folder / "accounts.json"
        provision(registry, "demo", "sample", "owner", password)
        env = dict(os.environ, GST_ACCOUNTS=str(registry), GST_DB_PATH=str(folder/"temp.db"))
        for name in list(env):
            if name.startswith("GST_SMTP"):
                env.pop(name)
        proc = subprocess.Popen([sys.executable, "-m", "backend.server_standalone"],
                                env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(80):
                if proc.poll() is not None:
                    raise RuntimeError("Test API exited")
                try:
                    with urllib.request.urlopen(URL + "/api/session",timeout=1) as response:
                        assert json.load(response)["protected"]
                    break
                except OSError:
                    time.sleep(.15)
            else:
                raise RuntimeError("Test API unavailable")
            with sync_playwright() as pw:
                opts = {"channel":"msedge"} if sys.platform=="win32" else {}
                browser = pw.chromium.launch(**opts)
                test_ui(browser.new_page(), password, folder)
                browser.close()
        finally:
            proc.terminate()
            proc.wait()
    print(len(results), "workflows passed")
    if failures:
        raise SystemExit(str(failures))


if __name__ == "__main__":
    main()
