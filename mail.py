"""
Sending email through the SMTP server set in .env: SMTP_HOST, SMTP_PORT,
SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM and SMTP_SECURITY (starttls, ssl
or none). With no SMTP_HOST, Knight sends no email
Used by the alerts the import makes
"""
import os
import smtplib
import ssl
from email.message import EmailMessage
import config  # noqa: F401, loads .env

SECURITY = ["starttls", "ssl", "none"]
TIMEOUT = 10  # seconds to wait for the mail server
# reserved for examples and tests, so mail to them can never arrive
NO_MAIL_DOMAINS = {"example.com", "example.net", "example.org"}
NO_MAIL_ENDINGS = (".example", ".invalid", ".localhost", ".test")


class MailFailed(Exception):
    """The mail server could not be used. sent are the addresses whose
    email went before it failed
    """

    def __init__(self, message, sent=()):
        super().__init__(message)
        self.sent = list(sent)


def mail_settings():
    """The SMTP settings from .env, None if SMTP_HOST is not set"""
    host = os.getenv("SMTP_HOST", "").strip()
    if not host:
        return None
    try:
        host.encode("idna")  # as connecting does, fails here
    except UnicodeError:
        raise MailFailed(f"SMTP_HOST {host!r} is not a host name") from None
    security = (os.getenv("SMTP_SECURITY", "").strip().lower()
                or "starttls")
    if security not in SECURITY:
        raise MailFailed("SMTP_SECURITY must be one of: "
                         + ", ".join(SECURITY))
    port = os.getenv("SMTP_PORT", "").strip()
    if not port:
        port = "465" if security == "ssl" else "587"
    if (not port.isdecimal() or len(port) > 5
            or not 1 <= int(port) <= 65535):
        raise MailFailed("SMTP_PORT must be a whole number from 1 to 65535")
    username = os.getenv("SMTP_USERNAME", "").strip()
    if username and security == "none":
        # the login would cross the network as plain text
        raise MailFailed("SMTP_SECURITY is none, so the password would be "
                         "sent unencrypted. Use starttls or ssl, or no "
                         "SMTP_USERNAME for a test server such as Mailpit")
    return {
        "host": host,
        "port": int(port),
        "security": security,
        "username": username,
        "password": os.getenv("SMTP_PASSWORD", ""),
        "sender": (os.getenv("SMTP_FROM", "").strip() or username
                   or "knight@localhost"),
    }


def can_receive_mail(address):
    """False for addresses at reserved domains such as example.com"""
    domain = str(address).rpartition("@")[2].lower()
    return bool(domain) and not (domain in NO_MAIL_DOMAINS
                                 or ("." + domain).endswith(NO_MAIL_ENDINGS))


def connect(settings):
    """An open, logged in connection to the mail server"""
    context = ssl.create_default_context()  # checks the server certificate
    if settings["security"] == "ssl":
        server = smtplib.SMTP_SSL(settings["host"], settings["port"],
                                  timeout=TIMEOUT, context=context)
    else:
        server = smtplib.SMTP(settings["host"], settings["port"],
                              timeout=TIMEOUT)
    try:
        if settings["security"] == "starttls":
            server.starttls(context=context)
        if settings["username"]:
            server.login(settings["username"], settings["password"])
    except BaseException:
        server.close()  # do not leave it open if TLS or the login fails
        raise
    return server


def send_emails(messages):
    """Send (to, subject, text) emails over one connection
    Returns the addresses the server refused, MailFailed if it can not be
    used, which says which emails went before that
    """
    settings = mail_settings()
    if settings is None:
        raise MailFailed("SMTP_HOST is not set, so no email can be sent")
    refused, sent = [], []
    try:
        with connect(settings) as server:
            for to, subject, text in messages:
                message = EmailMessage()
                message["From"] = settings["sender"]
                message["To"] = to
                message["Subject"] = subject
                message.set_content(text)
                try:
                    server.send_message(message)
                # the server said no to this email only, e.g. a size limit
                # or an accented address it can not take, so the rest go on
                except (smtplib.SMTPRecipientsRefused,
                        smtplib.SMTPResponseException,
                        smtplib.SMTPNotSupportedError):
                    refused.append(to)
                else:
                    sent.append(to)
    except (OSError, smtplib.SMTPException) as e:
        raise MailFailed(f"Could not send email through {settings['host']}:"
                         f"{settings['port']}: {e}", sent) from e
    return refused
