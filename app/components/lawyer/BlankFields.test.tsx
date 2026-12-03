import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import BlankFields from './BlankFields';

describe('BlankFields', () => {
    it('nabídne místa k doplnění a dosadí hodnotu na místo podtržítek', () => {
        const onChange = vi.fn();
        render(<BlankFields text={'Od data narození ______ se mění sazba.'} onChange={onChange} />);
        const input = screen.getByLabelText(/Doplnit: /);
        fireEvent.change(input, { target: { value: '1. 1. 2027' } });
        fireEvent.click(screen.getByText('Vložit do textu'));
        expect(onChange).toHaveBeenCalledWith('Od data narození 1. 1. 2027 se mění sazba.');
    });
    it('bez prázdných míst nic nevykreslí', () => {
        const { container } = render(<BlankFields text="Dobrý den, {jmeno}" onChange={() => {}} />);
        expect(container.innerHTML).toBe('');
    });
});
