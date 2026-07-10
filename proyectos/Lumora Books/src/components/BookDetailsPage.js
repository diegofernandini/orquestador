import React from 'react';
import AdvancedSearchBar from './AdvancedSearchBar';

const BookDetailsPage = ({ book }) => {
  return (
    <section className="book-details">
      <h1>{book.title}</h1>
      <p>Autor: {book.author}</p>
      <img src={book.image} alt={`Portada de ${book.title}`} />
      <button onClick={() => console.log('Add to cart')}>Agregar al carrito</button>
      <AdvancedSearchBar />
    </section>
  );
};

export default BookDetailsPage;
