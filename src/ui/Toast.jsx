import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext(() => {});

export function useToast() {
  return useContext(ToastContext);
}

const TONS = {
  succes:  'border-sarcelle-200 bg-white text-sable-900',
  urgence: 'border-urgence-200 bg-urgence-50 text-urgence-900',
};

export function ToastProvider({ children }) {
  const [messages, setMessages] = useState([]);

  const pousser = useCallback((texte, ton = 'succes') => {
    const id = crypto.randomUUID();
    setMessages((m) => [...m, { id, texte, ton }]);
    setTimeout(() => setMessages((m) => m.filter((x) => x.id !== id)), 4000);
  }, []);

  return (
    <ToastContext.Provider value={pousser}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        {messages.map((m) => (
          <div
            key={m.id}
            role="status"
            className={[
              'animate-apparition rounded-carte border px-4 py-3 text-base shadow-flottant',
              TONS[m.ton],
            ].join(' ')}
          >
            {m.texte}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
