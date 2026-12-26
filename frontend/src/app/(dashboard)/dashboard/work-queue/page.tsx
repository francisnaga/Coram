import { redirect } from 'next/navigation';

// Incoming items now live on the Tasks page.
export default function WorkQueuePage() {
  redirect('/dashboard/tasks');
}
