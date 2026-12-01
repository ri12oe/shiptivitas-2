# Shiptivitas - Task 2 Submission

- Backend: https://github.com/ri12oe/shiptivitas-2
- Frontend: https://github.com/ri12oe/shiptivitas-1

The board loads clients from the backend and saves card moves and priorities
to SQLite. No authentication is required.

## Run the application

Use Node.js 24.15 or later in the Node 24 series, or Node.js 26 or later.
Clone both repositories into the same parent directory:

```powershell
git clone https://github.com/ri12oe/shiptivitas-2.git
git clone https://github.com/ri12oe/shiptivitas-1.git
```

In one terminal, start the backend:

```powershell
cd shiptivitas-2
npm install
npm start
```

In a second terminal, start the frontend:

```powershell
cd shiptivitas-1
npm install
npm start
```

Open http://localhost:3000 and select **Shipping Requests**. The frontend
proxies API requests to the backend on port 3001.

## Test the acceptance criteria

1. Drag a card to a different lane. Confirm it appears in the destination
   and is removed from the original lane.
2. Move a card back to an earlier lane, then reorder cards within that lane.
   Confirm their top-to-bottom order matches the drop positions.
3. Refresh the browser. Confirm both the lane and order remain unchanged.
4. Visit http://localhost:3001/api/v1/clients and confirm the moved cards'
   `status` and 1-based `priority` reflect the board.

Moves update the backend's `clients.db`; manual testing changes its saved data.
If a save fails, the board displays an error and reloads the saved state.

## Automated tests

Run `npm test` in each repository. The backend tests use isolated databases;
an expected SQLite error is printed during the rollback test. The frontend
tests cover loading, card moves, and save failure recovery. Run `npm run build`
in the frontend repository to check its production build.

The backend's existing `npm run build` script has a Babel CLI conflict; use
`npm start` to run the backend.
