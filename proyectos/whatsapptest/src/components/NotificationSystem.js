import React from 'react';

const NotificationSystem = ({ notifications }) => {
  return (
    <aside className="max-w-md mx-auto p-4 bg-white shadow-lg rounded">
      <h2 className="text-xl font-bold mb-4">Notifications</h2>
      {notifications.map((notification, index) => (
        <div key={index} className="p-3 border-b last:border-none flex items-center justify-between hover:bg-gray-100 cursor-pointer">
          <span>{notification.message}</span>
          <button onClick={() => console.log('Mark as read')} className="bg-green-500 text-white px-3 py-1 rounded">Read</button>
        </div>
      ))}
    </aside>
  );
};

export default NotificationSystem;
