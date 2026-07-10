import React from 'react';

const FeaturedSection = ({ books }) => {
  return (
    <section className="featured">
      {books.map(book => (
        <div key={book.id} className="book-item">
          <h3>{book.title}</h3>
          <p>{book.author}</p>
        </div>
      ))}
    </section>
  );
};

export default FeaturedSection;
