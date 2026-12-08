import { useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';

export default function PublicLayout({ children }) {
  const { pathname } = useLocation();

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}
    >
      <Navbar />
      <main key={pathname} className="flex-1 animate-page-enter">
        {children}
      </main>
      <Footer />
    </div>
  );
}
