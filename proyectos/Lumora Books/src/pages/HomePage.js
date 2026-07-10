import React from 'react';
import Navbar from '../components/Navbar';
import FeaturedSection from '../components/FeaturedSection';

const HomePage = ({ books }) => {
  const featuredBooks = books.slice(0, 3); // Ejemplo de selección de libros destacados

  return (
    <div>
      <Navbar />
      <FeaturedSection books={featuredBooks} />
    </div>
  );
};

export default HomePage;
