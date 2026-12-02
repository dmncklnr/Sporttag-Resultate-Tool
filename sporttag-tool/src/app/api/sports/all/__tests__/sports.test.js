/** @jest-environment node */
import { GET } from '../route';
import sql from '@/app/lib/db';

jest.mock('@/app/lib/db', () => ({ __esModule: true, default: jest.fn() }));

jest.mock('@/app/lib/auth', () => ({
    requireAnyRole: jest.fn(() => ({ id: 'user123', role: 'teacher' })),
}));

describe('GET /api/sports/all', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should return 200 and all sports', async () => {
        const mockData = [
            { id: 1, code: '100M', name: '100m Sprint', svg_url: '/svg/100m.svg' },
            { id: 2, code: 'LJ', name: 'Weitsprung', svg_url: '/svg/lj.svg' },
        ];

        sql.mockResolvedValueOnce(mockData);

        const req = { url: 'http://localhost/api/sports/all' };
        const res = await GET(req);
        const json = await res.json();

        expect(res.status).toBe(200);
        expect(json.data).toEqual(mockData);
    });

    it('should propagate a database failure to the route error handler', async () => {
        const error = new Error('Fehler');
        sql.mockRejectedValueOnce(error);

        const req = { url: 'http://localhost/api/sports/all' };

        await expect(GET(req)).rejects.toThrow(error);
    });
});
