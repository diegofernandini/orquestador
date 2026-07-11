import React from 'react';

export default function BookCard({ title, author, coverImage, rating, genre }) {
  return (
    <article 
      role="listitem" 
      aria-label={`Book: ${title} by ${author}`}
      className="book-card"
    >
      <img 
        src={coverImage} 
        alt={`Book cover for ${title} by ${author}`}
        className="book-cover"
        aria-hidden="true"
      />
      <div className="book-content">
        <h3 className="book-title">{title}</h3>
        <p className="book-author">{author}</p>
        <div className="book-meta">
          <span className="book-rating">{rating}</span>
          <span className="book-genre">{genre}</span>
        </div>
      </div>
    </article>
  );
}
