import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

const getUserClient = (req: Request) => {
  const token = getBearerToken(req.headers.authorization);
  if (!token) throw new Error('Authenticated session is missing');
  return createUserSupabaseClient(token);
};

export const getClients = async (req: Request, res: Response) => {
  try {
    const userId = req.auth.userId;
    const client = getUserClient(req);

    const { data, error } = await client
      .from('clients')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data ?? []);
  } catch {
    res.status(500).json({ error: 'Unable to load clients' });
  }
};

export const createClient = async (req: Request, res: Response) => {
  try {
    const userId = req.auth.userId;
    const client = getUserClient(req);
    const { name, contact_info } = req.body;

    const { data, error } = await client
      .from('clients')
      .insert({ name, contact_info, user_id: userId })
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch {
    res.status(500).json({ error: 'Unable to create client' });
  }
};

export const updateClient = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.auth.userId;
    const client = getUserClient(req);
    const { name, contact_info } = req.body;

    const { data, error } = await client
      .from('clients')
      .update({ name, contact_info })
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    res.json(data);
  } catch {
    res.status(500).json({ error: 'Unable to update client' });
  }
};

/**
 * Legacy hard-delete would cascade to connected cases and documents.
 * Archiving will replace this endpoint once the new lifecycle schema is in place.
 */
export const deleteClient = async (_req: Request, res: Response) => {
  res.status(409).json({
    error: 'Client deletion is disabled. Use the archive workflow when available.',
  });
};
