import { mattersApi } from './api';

export const matterOptions = async () =>
  (await mattersApi.list({ limit: 200 })).data.map((matter) => ({ value: matter.id, label: `${matter.reference} · ${matter.title}` }));
