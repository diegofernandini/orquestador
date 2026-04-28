import React from 'react';
import { Link } from 'react-router-dom';

const Navbar = () => {
  return (
    <nav className="bg-white shadow-lg">
      <div className="container mx-auto px-4 py-2 flex justify-between items-center">
        <Link to="/" className="text-blue-500 font-bold text-xl">WhatsApp Test</Link>
        <ul className="flex space-x-4">
          <li><Link to="/login" className="hover:text-gray-700">Login</Link></li>
          <li><Link to="/register" className="hover:text-gray-700">Register</Link></li>
          <li><Link to="/search" className="hover:text-gray-700">Search</Link></li>
          <li><Link to="/notifications" className="hover:text-gray-700">Notifications</Link></li>
          <li><Link to="/map" className="hover:text-gray-700">Map</Link></li>
        </ul>
      </div>
    </nav>
  );
};

export default Navbar;
