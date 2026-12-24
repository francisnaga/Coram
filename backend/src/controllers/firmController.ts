import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

const getAuthenticatedContext = (req: Request) => {
  const userId = (req as any).auth?.userId as string | undefined;
  const accessToken = getBearerToken(req.headers.authorization);

  if (!userId || !accessToken) {
    throw new Error('Authenticated user context is missing');
  }

  return { userId, client: createUserSupabaseClient(accessToken) };
};

export const getMyFirms = async (req: Request, res: Response) => {
  try {
    const { userId, client } = getAuthenticatedContext(req);

    const { data, error } = await client
      .from('firm_memberships')
      .select('firm_id, role, status, joined_at, firm:firms!inner(id, name, slug, timezone, status)')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: true });

    if (error) throw error;

    res.json({
      data: (data ?? []).map((membership: any) => ({
        id: membership.firm.id,
        name: membership.firm.name,
        slug: membership.firm.slug,
        timezone: membership.firm.timezone,
        status: membership.firm.status,
        membership: {
          role: membership.role,
          status: membership.status,
          joined_at: membership.joined_at,
        },
      })),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Unable to load firms' });
  }
};

export const createFirm = async (req: Request, res: Response) => {
  try {
    const { client } = getAuthenticatedContext(req);
    const name = String(req.body?.name ?? '').trim();

    const { data: firmId, error: createError } = await client.rpc(
      'create_firm_workspace',
      { p_name: name },
    );

    if (createError) throw createError;
    if (!firmId || typeof firmId !== 'string') {
      throw new Error('Firm creation did not return a valid workspace ID');
    }

    const { data: firm, error: readError } = await client
      .from('firms')
      .select('id, name, slug, timezone, status')
      .eq('id', firmId)
      .single();

    if (readError) throw readError;

    res.status(201).json({
      data: {
        ...firm,
        membership: {
          role: 'principal',
          status: 'active',
        },
      },
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Unable to create firm' });
  }
};
