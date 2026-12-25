import { Empty, PageHeader, Panel } from '@/components/ui/kit';

export default function DocumentsPage() {
  return (
    <>
      <PageHeader title="Documents" />
      <Panel>
        <Empty title="Document storage is not available yet">
          Uploads stay switched off until files can be stored privately with the same access rules as matters. Keep originals in your existing filing system.
        </Empty>
      </Panel>
    </>
  );
}
