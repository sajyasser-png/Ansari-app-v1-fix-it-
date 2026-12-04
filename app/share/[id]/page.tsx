import { getShare } from '@/lib/ansari/store';
import { SharedThreadView } from '@/components/ansari/SharedThreadView';
import { FirestoreShareLoader } from '@/components/ansari/FirestoreShareLoader';

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SharePage({ params }: PageProps) {
  const { id } = await params;
  const share = getShare(id);

  if (!share) {
    return <FirestoreShareLoader shareId={id} />;
  }

  return <SharedThreadView share={share} />;
}
