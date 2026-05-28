import React from 'react';
import Shelf from '../components/Shelf.jsx';

// In-app shelf view (with navbar). Route: /shelf
export default function ShelfPage() {
  return (
    <div className="page" style={{ paddingBottom: '2rem' }}>
      <Shelf embed={false} theme="dark" />
    </div>
  );
}
