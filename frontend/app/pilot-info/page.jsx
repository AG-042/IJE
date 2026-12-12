import Link from "next/link";
import { notFound } from "next/navigation";
import { PILOT_TERMS_VERSION } from "../onboarding/pilot-terms-version";

export const metadata = {
  title: "CapCut Pilot Privacy Notice and Terms | IJE",
  robots: { index: false, follow: false },
};

export default function PilotInfo() {
  if (process.env.IJE_INVITE_ONLY !== "1") notFound();
  return (
    <main style={{ maxWidth: "46rem", margin: "0 auto", padding: "2rem 1.25rem", lineHeight: 1.65 }}>
      <Link href="/">Back to IJE</Link>
      <h1>CapCut Pilot Privacy Notice and Terms</h1>
      <p>Pilot version {PILOT_TERMS_VERSION}. Applies only to this private test.</p>
      <h2>Privacy notice</h2>
      <p>IJE is operated by Chiagozie Stanley Nwobodo in Enugu, Nigeria. For privacy requests, contact <a href="mailto:nwobodochiagoziestanley@gmail.com">nwobodochiagoziestanley@gmail.com</a>.</p>
      <p>We use your email and optional first name for your account. We save acceptance of the terms, your goals, onboarding answers, lesson progress, coach messages, and screenshot feedback to provide the private pilot and let you come back to your work. We use basic activity counts and technical logs to operate and secure the test and understand where learners get stuck. We report anonymous totals and do not publish your details or quotes without separately asking.</p>
      <p>Vercel and Neon host the pilot and its database. OpenAI processes relevant text to generate your plans, lessons, and coach responses. If you opt into screenshot review, we send that screenshot to OpenAI and save the resulting feedback, not the image itself. You can skip screenshot review. These providers may process data outside Nigeria.</p>
      <p>IJE does not use your submissions to train models, and the tester API project is not opted into OpenAI sharing for foundation-model improvement. This is separate from processing needed to answer requests and OpenAI safety monitoring. See <a href="https://developers.openai.com/api/docs/guides/your-data">OpenAI’s API data handling</a>, including retention and exceptions.</p>
      <p>Do not enter names, contact details, passwords, sensitive information, or private work in lesson text. Crop screenshots to show only your practice timeline. We aim to delete identifiable records from the active pilot database within 30 days after the test ends. Provider logs and backups follow separate retention periods, and some records may need to be kept for legal or security reasons.</p>
      <p>You can stop at any time. Write to the privacy contact from the email you signed up with to request access, correction, deletion, or to exercise other applicable rights. Do not send passwords. You can also raise a concern with the <a href="https://ndpc.gov.ng/">Nigeria Data Protection Commission</a>.</p>
      <h2>Pilot terms</h2>
      <p>This is a free, invitation-only trial for adults aged 18 or older. Use your own account and keep your invite code private. Only share material you have permission to use. You keep ownership of your work and allow IJE to process what you submit to run the features described above.</p>
      <p>IJE is still being built. The test can change or end, and AI feedback can be wrong. Check your edit in CapCut and keep your original work. IJE is not affiliated with CapCut. These terms do not limit rights you have under applicable law.</p>
    </main>
  );
}
