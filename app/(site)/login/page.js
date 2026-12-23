import AuthForm from '../../components/AuthForm.js';

export const metadata = { title: 'Log in · QuickBucks' };

export default function LoginPage() {
  return <AuthForm mode="login" />;
}
