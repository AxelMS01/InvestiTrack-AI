import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SourceCards } from './source-cards';
import { test, expect } from 'vitest';

test('muestra la página y el fragmento reales de una fuente', () => {
  render(<MemoryRouter><SourceCards sources={[{
    id: 'source-1', documentId: 'document-1', title: 'Prueba sintética', version: 2,
    page: 3, excerpt: 'LUCERO-792 contiene 47 muestras',
  }]} /></MemoryRouter>);
  expect(screen.getByText(/página 3/)).toBeInTheDocument();
  expect(screen.getByText('LUCERO-792 contiene 47 muestras')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /abrir documento/i })).toHaveAttribute('href', '/documentos/document-1');
});
