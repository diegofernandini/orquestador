import React from 'react';

const UserProfile = ({ user }) => {
  return (
    <section className="user-profile">
      <h2>{user.name}</h2>
      <p>Email: {user.email}</p>
      <ul>
        <li>Histórico de compras:</li>
        {/* Listado de libros comprados */}
      </ul>
      <ul>
        <li>Preferencias:</li>
        {/* Preferencias del usuario */}
      </ul>
    </section>
  );
};

export default UserProfile;
