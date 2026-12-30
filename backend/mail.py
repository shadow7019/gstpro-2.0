"""Deliver explicit invitation notices via an authenticated TLS SMTP relay."""
from email.message import EmailMessage
import os
import re
import smtplib
import ssl


def send_notice(recipient):
    host = os.getenv("GST_SMTP_HOST")
    sender = os.getenv("GST_SMTP_FROM")
    username = os.getenv("GST_SMTP_USER")
    password = os.getenv("GST_SMTP_PASSWORD")
    if not all((host, sender, username, password)):
        raise ValueError("Missing mail configuration")
    if not all(re.fullmatch(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}", address)
               for address in (sender, recipient)):
        raise ValueError("Invalid email")
    message = EmailMessage()
    message["From"] = sender
    message["To"] = recipient
    message["Subject"] = "GST Pro review invitation"
    message.set_content(
        "You have been invited to review a GST Pro ledger. Contact the sender directly "
        "to arrange access. This notice does not provide credentials or grant access."
    )
    context = ssl.create_default_context(cafile=os.getenv("GST_SMTP_CA_FILE") or None)
    port = int(os.getenv("GST_SMTP_PORT", "465"))
    with smtplib.SMTP_SSL(host, port, timeout=10, context=context) as relay:
        relay.login(username, password)
        relay.send_message(message)
