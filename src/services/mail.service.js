import "dotenv/config";
import nodemailer from "nodemailer";
import { httpError } from "../utils/http-error.js";

const requiredSettings = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "MAIL_FROM",
];

for (const setting of requiredSettings) {
  if (!process.env[setting]) {
    throw new Error(`${setting} is required.`);
  }
}

const smtpPort = Number(process.env.SMTP_PORT);

if (
  !Number.isInteger(smtpPort) ||
  smtpPort < 1 ||
  smtpPort > 65535
) {
  throw new Error("SMTP_PORT must be a valid port number.");
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: smtpPort,
  secure: smtpPort === 465,
  requireTLS: smtpPort !== 465,

  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendOtpEmail(email, otp) {
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM,
      to: email,
      subject: "Verify your MindCare account",

      text: [
        `Your MindCare verification code is: ${otp}`,
        "",
        "This code expires in 5 minutes.",
        "Do not share this code with anyone.",
      ].join("\n"),
    });
  } catch (error) {
    console.error(
      "OTP email delivery failed:",
      error.code || "UNKNOWN"
    );

    throw httpError(
      503,
      "Could not send the verification email. Try resending it shortly."
    );
  }
}

async function sendAccountEmail(email, subject, text) {
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM,
      to: email,
      subject,
      text,
    });
  } catch (error) {
    console.error("Account email delivery failed:", error.code || "UNKNOWN");
    throw httpError(503, "Could not send the account email.");
  }
}

export function sendPasswordResetOtpEmail(email, otp) {
  return sendAccountEmail(
    email,
    "Reset your MindCare password",
    [
      `Your MindCare password reset code is: ${otp}`,
      "",
      "This code expires in 5 minutes.",
      "Do not share this code with anyone.",
      "",
      "If you did not request this, ignore this email.",
    ].join("\n")
  );
}

export function sendPasswordChangedEmail(email) {
  return sendAccountEmail(
    email,
    "Your MindCare password was changed",
    [
      "Your MindCare password was successfully changed.",
      "",
      "Existing login sessions have been invalidated.",
      "If you did not make this change, reset your password immediately.",
    ].join("\n")
  );
}
