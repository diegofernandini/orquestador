import React from 'react';
import BookDetailsPage from '../components/BookDetailsPage';
import ShoppingCart from '../components/ShoppingCart';
import AdvancedSearchBar from '../components/AdvancedSearchBar';

const DetailsPage = ({ book }) => {
  return (
    <section className="details-page">
      <BookDetailsPage book={book} />
      <ShoppingCart />
      <AdvancedSearchBar />
    </section>
  );
};

export default DetailsPage;
