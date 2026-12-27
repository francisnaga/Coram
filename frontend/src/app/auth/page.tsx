import AuthForm from './AuthForm';

export default async function AuthPage({ searchParams }: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const { mode } = await searchParams;
  const screen = mode === 'signup' || mode === 'forgot' ? mode : 'signin';
  return <AuthForm key={screen} mode={screen} />;
}
