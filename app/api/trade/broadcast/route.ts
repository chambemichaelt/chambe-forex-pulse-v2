import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { executeDemoSignal } from '@/lib/deriv/demo-execution';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    if (!['owner', 'broadcaster'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Broadcaster permission required' }, { status: 403 });
    }

    if (process.env.FOREXPULSE_DEMO_EXECUTION_ENABLED !== 'true') {
      return NextResponse.json(
        { error: 'Demo execution is disabled by the platform administrator.' },
        { status: 423 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const signalId = typeof body.signalId === 'string' ? body.signalId.trim() : '';
    const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
    const contractTypeValue = typeof body.contractType === 'string' ? body.contractType : body.direction;
    const contractType = typeof contractTypeValue === 'string' ? contractTypeValue.trim().toUpperCase() : '';
    const supportedContractTypes = new Set([
      'CALL','PUT','HIGHER','LOWER','UPORDOWN','EXPIRYRANGE','ONETOUCH','CALLE',
      'ASIAND','EXPIRYRANGEE','DIGITDIFF','DIGITMATCH','DIGITOVER','PUTE',
      'DIGITUNDER','NOTOUCH','RANGE','DIGITODD','TICKHIGH','TICKLOW','RESETCALL',
      'RESETPUT','RUNHIGH','RUNLOW','ACCU','VANILLALONGCALL','VANILLALONGPUT',
      'TURBOSLONG','TURBOSSHORT','MULTUP','MULTDOWN','ASIANU','EXPIRYMISSE',
      'EXPIRYMISS','DIGITEVEN'
    ]);
    const stake = Number(body.stake);
    const rawParameters = body.contractParameters && typeof body.contractParameters === 'object' && !Array.isArray(body.contractParameters)
      ? body.contractParameters as Record<string, unknown>
      : {};
    const duration = Number(rawParameters.duration ?? body.duration ?? 0);
    const durationUnitValue = rawParameters.duration_unit ?? body.durationUnit ?? 's';
    const durationUnit = ['s', 'm', 'h', 'd', 't'].includes(String(durationUnitValue))
      ? String(durationUnitValue) as 's' | 'm' | 'h' | 'd' | 't'
      : 's';
    const contractParameters: Record<string, unknown> = {};
    const allowedParameters = [
      'barrier','barrier2','multiplier','cancellation','limit_order','growth_rate',
      'date_expiry','duration','duration_unit','selected_tick','payout_per_point'
    ];
    for (const key of allowedParameters) {
      if (rawParameters[key] !== undefined) contractParameters[key] = rawParameters[key];
    }
    for (const key of ['barrier', 'barrier2']) {
      if (contractParameters[key] !== undefined) {
        const value = String(contractParameters[key]);
        if (!/^[+-]?[0-9]+\.?[0-9]*$/.test(value) || value.length > 20) {
          return NextResponse.json({ error: `${key} must be a numeric Deriv barrier.` }, { status: 400 });
        }
        contractParameters[key] = value;
      }
    }
    for (const key of ['multiplier', 'growth_rate', 'payout_per_point']) {
      if (contractParameters[key] !== undefined) {
        const value = Number(contractParameters[key]);
        if (!Number.isFinite(value) || value <= 0) {
          return NextResponse.json({ error: `${key} must be a positive number.` }, { status: 400 });
        }
        contractParameters[key] = value;
      }
    }
    if (contractParameters.date_expiry !== undefined) {
      const expiry = Number(contractParameters.date_expiry);
      if (!Number.isInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || expiry > 9999999999) {
        return NextResponse.json({ error: 'date_expiry must be a future Unix timestamp.' }, { status: 400 });
      }
      contractParameters.date_expiry = expiry;
    }
    if (contractParameters.selected_tick !== undefined) {
      const tick = Number(contractParameters.selected_tick);
      if (!Number.isInteger(tick) || tick < 1) {
        return NextResponse.json({ error: 'selected_tick must be a positive integer.' }, { status: 400 });
      }
      contractParameters.selected_tick = tick;
    }
    if (contractType === 'MULTUP' || contractType === 'MULTDOWN') {
      const multiplier = Number(contractParameters.multiplier);
      if (!Number.isFinite(multiplier) || multiplier <= 0) {
        return NextResponse.json({ error: 'Multipliers require a positive multiplier value.' }, { status: 400 });
      }
    }
    if (contractType === 'ACCU' && (!Number.isFinite(Number(contractParameters.growth_rate)) || Number(contractParameters.growth_rate) <= 0)) {
      return NextResponse.json({ error: 'Accumulator contracts require a positive growth_rate.' }, { status: 400 });
    }
    if (contractParameters.limit_order !== undefined) {
      const limit = contractParameters.limit_order as Record<string, unknown>;
      if (!limit || typeof limit !== 'object' || Array.isArray(limit) ||
          Object.keys(limit).some(key => !['take_profit','stop_loss'].includes(key)) ||
          Object.values(limit).some(value => !Number.isFinite(Number(value)) || Number(value) <= 0)) {
        return NextResponse.json({ error: 'limit_order may contain only positive take_profit and stop_loss values.' }, { status: 400 });
      }
    }
    if (contractParameters.cancellation !== undefined &&
        !/^\w+$/.test(String(contractParameters.cancellation))) {
      return NextResponse.json({ error: 'Invalid cancellation setting.' }, { status: 400 });
    }
    contractParameters.contract_type = contractType;
    contractParameters.symbol = symbol;

    if (!/^[A-Za-z0-9_-]{8,128}$/.test(signalId)) {
      return NextResponse.json({ error: 'A unique signalId (8–128 letters/numbers) is required.' }, { status: 400 });
    }
    if (!/^[A-Z0-9_]{2,30}$/.test(symbol)) {
      return NextResponse.json({ error: 'Invalid Deriv symbol.' }, { status: 400 });
    }
    if (!supportedContractTypes.has(contractType)) return NextResponse.json({ error: 'Unsupported Deriv contract type.' }, { status: 400 });
    if (!Number.isFinite(stake) || stake < 0.35 || stake > 1) {
      return NextResponse.json({ error: 'Demo signal stake must be between 0.35 and 1.00 account-currency units.' }, { status: 400 });
    }
    const hasExpiry = Number.isInteger(Number(contractParameters.date_expiry)) && Number(contractParameters.date_expiry) > Math.floor(Date.now() / 1000);
    const hasDuration = Number.isInteger(duration) && duration >= 1 && duration <= 99999999;
    const durationRequired = !['MULTUP', 'MULTDOWN', 'ACCU'].includes(contractType);
    if (durationRequired && !hasExpiry && !hasDuration) {
      return NextResponse.json({ error: 'Deriv requires a valid duration or future expiry for this contract.' }, { status: 400 });
    }
    if (hasDuration) {
      contractParameters.duration = duration;
      contractParameters.duration_unit = durationUnit;
    }

    const result = await executeDemoSignal(session.user.id, {
      signalId,
      symbol,
      contractType,
      stake,
      duration: hasDuration ? duration : 0,
      durationUnit,
      contractParameters,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : result.duplicate ? 409 : 422 });
  } catch (error) {
    console.error('Demo signal execution failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Demo signal execution failed' },
      { status: 500 }
    );
  }
}
