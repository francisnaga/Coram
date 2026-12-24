import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

const getUserClient = (req: Request) => {
  const token = getBearerToken(req.headers.authorization);
  if (!token) throw new Error('Authenticated session is missing');
  return createUserSupabaseClient(token);
};

export const getCases = async (req: Request, res: Response) => {
  try {
    const userId = req.auth.userId;
    const client = getUserClient(req);

    const { data, error } = await client
      .from('cases')
      .select('*, clients(name)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data ?? []);
  } catch {
    res.status(500).json({ error: 'Unable to load cases' });
  }
};

export const createCase = async (req: Request, res: Response) => {
  try {
    const userId = req.auth.userId;
    const client = getUserClient(req);
    const { client_id, title, type, status } = req.body;

    // The composite lookup ensures the selected client belongs to the caller's
    // legacy workspace before creating a linked case.
    const { data: clientRecord, error: clientError } = await client
      .from('clients')
      .select('id')
      .eq('id', client_id)
      .eq('user_id', userId)
      .maybeSingle();

    if (clientError) throw clientError;
    if (!clientRecord) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const { data, error } = await client
      .from('cases')
      .insert({ client_id, title, type, status, user_id: userId })
      .select('*, clients(name)')
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch {
    res.status(500).json({ error: 'Unable to create case' });
  }
};

export const updateCase = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.auth.userId;
    const client = getUserClient(req);
    const { title, type, status } = req.body;

    const { data, error } = await client
      .from('cases')
      .update({ title, type, status })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*, clients(name)')
      .single();

    if (error) throw error;
    res.json(data);
  } catch {
    res.status(500).json({ error: 'Unable to update case' });
  }
};

/**
 * Legacy hard-delete cascades through associated matter records and documents.
 * Archiving replaces hard deletion in the new matter lifecycle.
 */
export const deleteCase = async (_req: Request, res: Response) => {
  res.status(409).json({
    error: 'Case deletion is disabled. Use the archive workflow when available.',
  });
};
