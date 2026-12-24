import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';
import { escapeIlikeSearch, getValidParamId, parsePagination, sendDatabaseError } from '../lib/errors';
import { logger } from '../lib/logger';

const getContext = (req: Request) => {
  const firmId = req.firm?.id;
  const token = req.accessToken ?? getBearerToken(req.headers.authorization);
  if (!firmId || !token) return null;
  const client = req.supabase ?? createUserSupabaseClient(token);
  req.supabase = client;
  return { firmId, client };
};

export const getClients = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { from, to } = parsePagination(req.query, 100, 200);
  let query = context.client
    .from('clients')
    .select('id, firm_id, name, contact_info, created_at, updated_at')
    .eq('firm_id', context.firmId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (typeof req.query.search === 'string') {
    const safeSearch = escapeIlikeSearch(req.query.search);
    if (safeSearch) {
      query = query.or(`name.ilike.%${safeSearch}%,contact_info.ilike.%${safeSearch}%`);
    }
  }

  const { data, error } = await query;
  if (error) {
    logger.error('Failed to list clients', { code: error.code, firmId: context.firmId });
    return sendDatabaseError(res, error, 'Client');
  }

  return res.json({ data: data ?? [] });
};

export const getClient = async (req: Request, res: Response) => {
  const id = getValidParamId(req);
  if (!id) return res.status(400).json({ error: 'Invalid client identifier.' });

  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('clients')
    .select('id, firm_id, name, contact_info, created_at, updated_at')
    .eq('id', id)
    .eq('firm_id', context.firmId)
    .maybeSingle();

  if (error) return sendDatabaseError(res, error, 'Client');
  if (!data) return res.status(404).json({ error: 'Client not found.' });
  return res.json({ data });
};

export const createClient = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { name, contact_info } = req.body as { name: string; contact_info?: string };
  const contactValue =
    contact_info !== undefined && contact_info.trim() !== '' ? contact_info.trim() : null;

  const { data, error } = await context.client
    .from('clients')
    .insert({
      firm_id: context.firmId,
      user_id: req.auth.userId,
      name: name.trim(),
      contact_info: contactValue,
    })
    .select('id, firm_id, name, contact_info, created_at, updated_at')
    .single();

  if (error) {
    logger.error('Failed to create client', { code: error.code, firmId: context.firmId });
    return sendDatabaseError(res, error, 'Client');
  }

  return res.status(201).json({ data });
};

export const updateClient = async (req: Request, res: Response) => {
  const id = getValidParamId(req);
  if (!id) return res.status(400).json({ error: 'Invalid client identifier.' });

  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { name, contact_info } = req.body as { name?: string; contact_info?: string | null };
  const patch: Record<string, string | null> = {};

  if (name !== undefined) {
    patch.name = name.trim();
  }
  if (contact_info !== undefined) {
    patch.contact_info =
      contact_info === null || contact_info.trim() === '' ? null : contact_info.trim();
  }

  const { data, error } = await context.client
    .from('clients')
    .update(patch)
    .eq('id', id)
    .eq('firm_id', context.firmId)
    .select('id, firm_id, name, contact_info, created_at, updated_at')
    .maybeSingle();

  if (error) {
    logger.error('Failed to update client', { code: error.code, firmId: context.firmId });
    return sendDatabaseError(res, error, 'Client');
  }

  if (!data) return res.status(404).json({ error: 'Client not found.' });
  return res.json({ data });
};

/**
 * Client deletion remains disabled. Legal records are archived, not hard-deleted.
 */
export const deleteClient = async (_req: Request, res: Response) => {
  return res.status(409).json({
    error: 'Client deletion is disabled. Legal records are retained for audit continuity.',
  });
};
