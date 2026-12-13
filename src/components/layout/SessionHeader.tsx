import React from 'react';

interface SessionData {
  id: string;
  config: {
    name: string;
    puzzles: string[];
  };
}

interface SessionHeaderProps {
  sessions: SessionData[];
  activeSessionId: string | null;
  onSetActive: (id: string | null) => void;
  onDeleteSession: (id: string) => void;
}

export function SessionHeader({ sessions, activeSessionId, onSetActive, onDeleteSession }: SessionHeaderProps) {
  const handleSessionClick = (id: string) => {
    onSetActive(id);
  };

  return (
    <div className="session-header">
      <div className="session-actions">
        <button 
          onClick={() => setShowNewSessionModal(true)}
          className="btn btn-icon"
          title="New session"
        >
          +
        </button>
      </div>
      
      <select 
        value={activeSessionId || ''}
        onChange={(e) => handleSessionClick(e.target.value)}
        className="session-select"
      >
        <option value="">-- Select Session --</option>
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>
            {session.config.name}
          </option>
        ))}
      </select>
      
      <button 
        onClick={() => onDeleteSession(activeSessionId || '')}
        className="btn btn-danger"
        disabled={!activeSessionId}
        title="Delete session"
      >
        delete
      </button>
    </div>
  );
}