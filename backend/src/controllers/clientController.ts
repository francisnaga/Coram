import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

const getRequestClient = (req: Request) => {
  const token = getBearerToken(req.headers.authorization);
  if (!token) throw new Error('Authenticated session is missing');
  return createUserSupabaseClient(token);
};

export const getClients = async (req: Request, res: Response) => {
  try {
    const firmId = req.firm?.id;
    if (!firmId) return res.status(400).json({ error: 'An active firm is required.' });

    const client = getRequestClient(req);
    const { data, error } = await client
      .from('clients')
      .select('id, firm_id, name, contact_info, created_at')
      .eq('firm_id', firmId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return res.json(data ?? []);
  } catch {
    return res.status(500).json({ error: 'Unable to load clients.' });
  }
};

export const createClient = async (req: Request, res: Response) => {
  try {
    const firmId = req.firm?.id;
    const userId = req.auth.userId;
    if (!firmId) return res.status(400).json({ error: 'An active firm is required.' });

    const client = getRequestClient(req);
    const { name, contact_info } = req.body;

    const { data, error } = await client
      .from('clients')
      .insert({
        firm_id: firmId,
        user_id: userId,
        name,
        contact_info: contact_info ?? null,
      })
      .select('id, firm_id, name, contact_info, created_at')
      .single();

    if (error) throw error;
    return res.status(201).json(data);
  } catch {
    return res.status(500).json({ error: 'Unable to create client.' });
  }
};

export const updateClient = async (req: Request, res: Response) => {
  try {
    const firmId = req.firm?.id;
    if (!firmId) return res.status(400).json({ error: 'An active firm is required.' });

    const client = getRequestClient(req);
    const { name, contact_info } = req.body;

    const { data, error } = await client
      .from('clients')
      .update({ name, contact_info: contact_info ?? null })
      .eq('id', req.params.id)
      .eq('firm_id', firmId)
      .select('id, firm_id, name, contact_info, created_at')
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Client not found.' });
    return res.json(data);
  } catch {
    return res.status(500).json({ error: 'Unable to update client.' });
  }
};

/**
 * Client deletion remains disabled. Legal records are archived, not hard-deleted.
 */
export const deleteClient = async (_req: Request, res: Response) => {
  return res.status(409).json({
    error: 'Client deletion is disabled. Use the archive workflow when available.',
  });
};
