import React from 'react';

export default function BookCard({ 
  title, 
  author, 
  coverImage, 
  rating, 
  price, 
  accessibilitySummary 
}) {
  return (
    <article 
      role="article" 
      aria-label={accessibilitySummary}
      tabIndex={0}
      className="book-card"
    >
      <div className="book-cover">
        <img 
          src={coverImage} 
          alt={title} 
          className="book-image"
        />
      </div>
      <div className="book-content">
        <h3 className="book-title">{title}</h3>
        <p className="book-author">{author}</p>
        <div className="book-meta">
          <span className="book-rating">★ {rating}</span>
          <span className="book-price">{price}</span>
        </div>
      </div>
    </article>
  );
}
