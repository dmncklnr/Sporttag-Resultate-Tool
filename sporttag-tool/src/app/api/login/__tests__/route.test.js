/** @jest-environment node */
import { POST } from '../route';
import sql from '@/app/lib/db';

jest.mock('@/app/lib/db', () => ({ __esModule: true, default: jest.fn() }));

describe('Login Route', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should return 400 if username or password is missing', async () => {
        const req = { json: async () => ({ username: '' }) };

        const res = await POST(req);

        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'Benutzername und Passwort erforderlich' });
        expect(sql).not.toHaveBeenCalled();
    });
});
