import { NextResponse } from 'next/server';

/**
 * Legacy token-injection endpoint retired.
 * Customer accounts must be connected through the authenticated
 * registration + Deriv OAuth/PAT onboarding routes.
 */
export async function POST() {
  return NextResponse.json(
    {
      error: 'This legacy endpoint is disabled. Connect customer accounts through the secure Forex Pulse onboarding flow.',
    },
    { status: 410 }
  );
}
