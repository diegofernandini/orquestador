import React, { useState } from 'react';
import { Link } from 'react-router-dom';

export default function Header() {
  const [isSearchOpen, setSearchOpen] = useState(false);
  const [isAccessibilityOpen, setAccessibilityOpen] = useState(false);

  return (
    <header className="header" role="banner">
      <div className="header-container">
        <div className="logo">
          <Link to="/" className="logo-link">
            <span className="logo-text">BookAccess</span>
          </Link>
        </div>
        
        <div className="search-container">
          <button 
            className="search-toggle" 
            onClick={() => setSearchOpen(!isSearchOpen)}
            aria-expanded={isSearchOpen}
            aria-label="Toggle search"
          >
            🔍
          </button>
          {isSearchOpen && (
            <div className="search-input-wrapper">
              <input 
                type="text" 
                placeholder="Search books..." 
                className="search-input"
                aria-label="Book search"
              />
            </div>
          )}
        </div>

        <div className="accessibility-controls">
          <button 
            className="accessibility-toggle" 
            onClick={() => setAccessibilityOpen(!isAccessibilityOpen)}
            aria-expanded={isAccessibilityOpen}
            aria-label="Toggle accessibility settings"
          >
            ♿
          </button>
          {isAccessibilityOpen && (
            <div className="accessibility-menu">
              <button className="accessibility-option">High Contrast Mode</button>
              <button className="accessibility-option">Larger Text</button>
              <button className="accessibility-option">Screen Reader Mode</button>
            </div>
          )}
        </div>

        <nav className="main-nav" aria-label="Main navigation">
          <ul className="nav-list">
            <li className="nav-item">
              <Link to="/" className="nav-link">Discover</Link>
            </li>
            <li className="nav-item">
              <Link to="/library" className="nav-link">My Books</Link>
            </li>
            <li className="nav-item">
              <Link to="/settings" className="nav-link">Settings</Link>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
