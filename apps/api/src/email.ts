export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
}

export class EmailService {
  /**
   * Dispatches assessment invitation email with candidate's secret exam code.
   */
  public static async sendExamInvitation(data: {
    candidateName: string;
    candidateEmail: string;
    assessmentTitle: string;
    durationMinutes: number;
    secretCode: string;
    examUrl: string;
  }): Promise<{ success: boolean; messageId: string }> {
    const subject = `Your Proctored Coding Assessment: ${data.assessmentTitle}`;
    const html = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 6px; border: 1px solid #1e293b;">
        <h1 style="color: #38bdf8; font-size: 22px; margin-bottom: 8px;">NexusProctor Coding Assessment</h1>
        <p style="color: #94a3b8; font-size: 14px;">Hello ${data.candidateName},</p>
        <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
          You have been invited to complete a technical coding assessment for <strong>${data.assessmentTitle}</strong> (${data.durationMinutes} minutes limit).
        </p>

        <div style="background: #111827; padding: 20px; border-radius: 4px; border: 1px solid #27354a; margin: 24px 0; text-align: center;">
          <p style="color: #94a3b8; font-size: 11px; text-transform: uppercase; margin-bottom: 6px; letter-spacing: 0.05em;">Your Secret Exam Access Code</p>
          <div style="font-size: 26px; font-weight: bold; color: #38bdf8; font-family: monospace; letter-spacing: 0.1em;">
            ${data.secretCode}
          </div>
        </div>

        <h3 style="color: #e2e8f0; font-size: 14px; margin-bottom: 8px;">Hardware & AI Proctoring Prerequisites:</h3>
        <ul style="color: #94a3b8; font-size: 13px; line-height: 1.6; padding-left: 20px; margin-bottom: 24px;">
          <li>A functional webcam and microphone are required for biometric face & voice telemetry.</li>
          <li>Tab switching and window blurs are automatically logged and will count toward penalty strikes.</li>
          <li>Please remain in a quiet, well-lit environment for the entire exam duration.</li>
        </ul>

        <div style="text-align: center;">
          <a href="${data.examUrl}" style="background: #0284c7; color: #ffffff; padding: 12px 26px; border-radius: 4px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">
            Launch Assessment Room →
          </a>
        </div>

        <p style="color: #64748b; font-size: 11px; margin-top: 32px; border-top: 1px solid #1e293b; padding-top: 16px;">
          Nexus Cloud Technologies Recruitment Engine • Automated Proctoring Notification
        </p>
      </div>
    `;

    console.log(`\n======================================================`);
    console.log(`✉️ [Email Dispatcher] SENT EXAM INVITATION`);
    console.log(`   To:           ${data.candidateEmail}`);
    console.log(`   Candidate:    ${data.candidateName}`);
    console.log(`   Secret Code:  ${data.secretCode}`);
    console.log(`   Assessment:   ${data.assessmentTitle}`);
    console.log(`   Link:         ${data.examUrl}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      messageId: `msg_inv_${Date.now()}`,
    };
  }

  /**
   * Dispatches Re-Examination / Retry invitation email with a new access code.
   */
  public static async sendReExamInvitation(data: {
    candidateName: string;
    candidateEmail: string;
    assessmentTitle: string;
    durationMinutes: number;
    secretCode: string;
    examUrl: string;
    notes?: string;
  }): Promise<{ success: boolean; messageId: string }> {
    const subject = `Re-Examination Granted: ${data.assessmentTitle}`;
    const html = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 6px; border: 1px solid #1e293b;">
        <h1 style="color: #fbbf24; font-size: 22px; margin-bottom: 8px;">Re-Examination Request Approved</h1>
        <p style="color: #94a3b8; font-size: 14px;">Hello ${data.candidateName},</p>
        <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
          The recruitment evaluation team has reviewed your assessment and approved a <strong>Re-Examination attempt</strong> for <strong>${data.assessmentTitle}</strong> (${data.durationMinutes} minutes).
        </p>

        ${
          data.notes
            ? `
          <div style="background: rgba(245, 158, 11, 0.1); padding: 14px; border-radius: 4px; border: 1px solid rgba(245, 158, 11, 0.3); margin: 18px 0;">
            <strong style="color: #fbbf24; font-size: 12px; text-transform: uppercase;">HR Reviewer Note:</strong>
            <p style="color: #e2e8f0; font-size: 13px; margin-top: 4px; line-height: 1.5;">${data.notes}</p>
          </div>
        `
            : ''
        }

        <div style="background: #111827; padding: 20px; border-radius: 4px; border: 1px solid #27354a; margin: 24px 0; text-align: center;">
          <p style="color: #94a3b8; font-size: 11px; text-transform: uppercase; margin-bottom: 6px; letter-spacing: 0.05em;">Your New Secret Exam Code</p>
          <div style="font-size: 28px; font-weight: bold; color: #fbbf24; font-family: monospace; letter-spacing: 0.1em;">
            ${data.secretCode}
          </div>
        </div>

        <h3 style="color: #e2e8f0; font-size: 14px; margin-bottom: 8px;">Important Instructions for your Retry:</h3>
        <ul style="color: #94a3b8; font-size: 13px; line-height: 1.6; padding-left: 20px; margin-bottom: 24px;">
          <li>Your previous attempt has been reset. All test cases and algorithmic questions will be freshly evaluated.</li>
          <li>Ensure stable camera and microphone connections before starting.</li>
          <li>Avoid switching browser windows or opening devtools to prevent automated penalty strikes.</li>
        </ul>

        <div style="text-align: center;">
          <a href="${data.examUrl}" style="background: #d97706; color: #ffffff; padding: 12px 26px; border-radius: 4px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">
            Launch Re-Exam Session →
          </a>
        </div>

        <p style="color: #64748b; font-size: 11px; margin-top: 32px; border-top: 1px solid #1e293b; padding-top: 16px;">
          Nexus Cloud Technologies Recruitment Engine • Automated Re-Exam Dispatch
        </p>
      </div>
    `;

    console.log(`\n======================================================`);
    console.log(`✉️ [Email Dispatcher] SENT RE-EXAM / RETRY INVITATION`);
    console.log(`   To:           ${data.candidateEmail}`);
    console.log(`   Candidate:    ${data.candidateName}`);
    console.log(`   New Code:     ${data.secretCode}`);
    console.log(`   Assessment:   ${data.assessmentTitle}`);
    console.log(`   Review Notes: ${data.notes || 'None'}`);
    console.log(`   Link:         ${data.examUrl}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      messageId: `msg_retry_${Date.now()}`,
    };
  }

  /**
   * Dispatches Candidate Rejection Email.
   */
  public static async sendRejectionNotice(data: {
    candidateName: string;
    candidateEmail: string;
    jobTitle: string;
    companyName: string;
    notes?: string;
  }): Promise<{ success: boolean; messageId: string }> {
    const subject = `Update regarding your application for ${data.jobTitle}`;
    const html = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 6px; border: 1px solid #1e293b;">
        <h1 style="color: #f87171; font-size: 20px; margin-bottom: 8px;">Application Status Update</h1>
        <p style="color: #94a3b8; font-size: 14px;">Dear ${data.candidateName},</p>
        <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6; margin-top: 12px;">
          Thank you for taking the time to participate in our technical assessment process for the <strong>${data.jobTitle}</strong> position at <strong>${data.companyName}</strong>.
        </p>
        <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6; margin-top: 12px;">
          After reviewing your assessment performance and proctoring telemetry against our current benchmark criteria, we regret to inform you that we will not be moving forward with your candidacy for this specific role at this time.
        </p>

        ${
          data.notes
            ? `
          <div style="background: rgba(239, 68, 68, 0.08); padding: 14px; border-radius: 4px; border: 1px solid rgba(239, 68, 68, 0.25); margin: 20px 0;">
            <strong style="color: #f87171; font-size: 12px; text-transform: uppercase;">Reviewer Feedback:</strong>
            <p style="color: #e2e8f0; font-size: 13px; margin-top: 4px; line-height: 1.5;">${data.notes}</p>
          </div>
        `
            : ''
        }

        <p style="color: #94a3b8; font-size: 13px; line-height: 1.6; margin-top: 16px;">
          We appreciate your interest in our company and encourage you to apply for future technical openings that match your background. We wish you every success in your career journey.
        </p>

        <p style="color: #64748b; font-size: 11px; margin-top: 32px; border-top: 1px solid #1e293b; padding-top: 16px;">
          ${data.companyName} Talent Acquisition Team • Automated Notice
        </p>
      </div>
    `;

    console.log(`\n======================================================`);
    console.log(`✉️ [Email Dispatcher] SENT CANDIDATE REJECTION NOTICE`);
    console.log(`   To:           ${data.candidateEmail}`);
    console.log(`   Candidate:    ${data.candidateName}`);
    console.log(`   Job Title:    ${data.jobTitle}`);
    console.log(`   Notes:        ${data.notes || 'None'}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      messageId: `msg_rej_${Date.now()}`,
    };
  }

  /**
   * Dispatches Candidate Shortlist / Next Round Invitation Email.
   */
  public static async sendShortlistNotice(data: {
    candidateName: string;
    candidateEmail: string;
    jobTitle: string;
    companyName: string;
    notes?: string;
  }): Promise<{ success: boolean; messageId: string }> {
    const subject = `Congratulations! You have been shortlisted for ${data.jobTitle}`;
    const html = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 6px; border: 1px solid #1e293b;">
        <h1 style="color: #34d399; font-size: 22px; margin-bottom: 8px;">Congratulations! You are Shortlisted</h1>
        <p style="color: #94a3b8; font-size: 14px;">Dear ${data.candidateName},</p>
        <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6; margin-top: 12px;">
          We are thrilled to inform you that you have successfully passed our technical assessment benchmark with verified proctoring integrity for the <strong>${data.jobTitle}</strong> position at <strong>${data.companyName}</strong>.
        </p>

        ${
          data.notes
            ? `
          <div style="background: rgba(16, 185, 129, 0.1); padding: 14px; border-radius: 4px; border: 1px solid rgba(16, 185, 129, 0.3); margin: 20px 0;">
            <strong style="color: #34d399; font-size: 12px; text-transform: uppercase;">Reviewer Notes:</strong>
            <p style="color: #e2e8f0; font-size: 13px; margin-top: 4px; line-height: 1.5;">${data.notes}</p>
          </div>
        `
            : ''
        }

        <p style="color: #94a3b8; font-size: 13px; line-height: 1.6; margin-top: 16px;">
          Our Talent Acquisition team will reach out to you within 24-48 hours to schedule your final technical architecture interview with the engineering leadership team.
        </p>

        <p style="color: #64748b; font-size: 11px; margin-top: 32px; border-top: 1px solid #1e293b; padding-top: 16px;">
          ${data.companyName} Talent Acquisition Team • Automated Shortlist Notification
        </p>
      </div>
    `;

    console.log(`\n======================================================`);
    console.log(`✉️ [Email Dispatcher] SENT SHORTLIST INVITATION`);
    console.log(`   To:           ${data.candidateEmail}`);
    console.log(`   Candidate:    ${data.candidateName}`);
    console.log(`   Job Title:    ${data.jobTitle}`);
    console.log(`   Notes:        ${data.notes || 'None'}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      messageId: `msg_sl_${Date.now()}`,
    };
  }

  /**
   * Dispatches exam completion scorecard digest to HR hiring managers.
   */
  public static async sendHrScoreDigest(data: {
    hrEmail: string;
    candidateName: string;
    score: number;
    maxScore: number;
    trustScore: number;
    violationsCount: number;
    reportUrl: string;
  }): Promise<{ success: boolean; messageId: string }> {
    console.log(`\n======================================================`);
    console.log(`✉️ [Email Dispatcher] SENT HR SCORE DIGEST`);
    console.log(`   To:          ${data.hrEmail}`);
    console.log(`   Candidate:   ${data.candidateName}`);
    console.log(`   Score:       ${data.score}/${data.maxScore} (${Math.round((data.score / data.maxScore) * 100)}%)`);
    console.log(`   Trust Score: ${data.trustScore}% (${data.violationsCount} violations)`);
    console.log(`   Report:      ${data.reportUrl}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      messageId: `digest_${Date.now()}`,
    };
  }
}
