import React from 'react';
import UserProfile from '../components/UserProfile';

const ProfilePage = ({ user }) => {
  return (
    <div>
      <UserProfile user={user} />
    </div>
  );
};

export default ProfilePage;
