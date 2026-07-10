import Link from 'next/link';

const Header = () => {
  return (
    <header className="bg-blue-800 text-white p-4">
      <div className="container mx-auto flex justify-between items-center">
        <Link href="/">
          <a>Lumora Books</a>
        </Link>
        <nav>
          <ul className="flex space-x-4">
            <li><Link href="/"><a>Home</a></Link></li>
            <li><Link href="/login"><a>Login</a></Link></li>
          </ul>
        </nav>
      </div>
    </header>
  );
};

export default Header;
