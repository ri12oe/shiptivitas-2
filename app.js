const express = require('express');

const statuses = ['backlog', 'in-progress', 'complete'];
const invalid = (message, longMessage) => ({
  message,
  long_message: longMessage,
});

function createApp(db) {
  const app = express();
  app.use(express.json());

  const allClients = db.prepare('select * from clients order by status, priority, id');
  const laneClients = db.prepare('select * from clients where status = ? order by priority, id');
  const clientById = db.prepare('select * from clients where id = ?');
  const updateClient = db.prepare('update clients set status = ?, priority = ? where id = ?');

  function getClient(req, res) {
    const rawId = req.params.id;
    const id = Number(rawId);
    if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id)) {
      res.status(400).send(invalid('Invalid id provided.', 'Id can only be a positive integer.'));
      return null;
    }
    const client = clientById.get(id);
    if (!client) {
      res.status(400).send(invalid('Invalid id provided.', 'Cannot find client with that id.'));
      return null;
    }
    return client;
  }

  const moveClient = db.transaction((client, targetStatus, requestedPriority) => {
    if (!statuses.includes(client.status)) {
      return { error: invalid('Invalid board state.', 'Client has an invalid status.'), status: 409 };
    }
    const source = laneClients.all(client.status);
    const target = targetStatus === client.status ? source : laneClients.all(targetStatus);
    for (const lane of target === source ? [source] : [source, target]) {
      if (lane.some((item, index) => item.priority !== index + 1)) {
        return { error: invalid('Invalid board state.', 'Lane priorities must be contiguous and start at 1.'), status: 409 };
      }
    }
    const sourceIndex = source.findIndex(item => item.id === client.id);
    if (sourceIndex === -1) {
      return { error: invalid('Invalid board state.', 'Client is not in a valid lane.'), status: 409 };
    }
    source.splice(sourceIndex, 1);
    const priority = requestedPriority === undefined
      ? (target === source ? sourceIndex + 1 : target.length + 1)
      : requestedPriority;
    if (priority < 1 || priority > target.length + 1) {
      return { error: invalid('Invalid priority provided.', 'Priority is outside the destination lane.'), status: 400 };
    }
    target.splice(priority - 1, 0, client);
    for (const lane of target === source ? [source] : [source, target]) {
      lane.forEach((item, index) => updateClient.run(
        lane === target ? targetStatus : client.status,
        index + 1,
        item.id,
      ));
    }
    return { clients: allClients.all() };
  });

  app.get('/', (req, res) => res.status(200).send({
    message: 'SHIPTIVITY API. Read documentation to see API docs',
  }));

  app.get('/api/v1/clients', (req, res) => {
    const status = req.query.status;
    if (status !== undefined && !statuses.includes(status)) {
      return res.status(400).send(invalid('Invalid status provided.', 'Status can only be one of the following: [backlog | in-progress | complete].'));
    }
    return res.status(200).send(status === undefined ? allClients.all() : laneClients.all(status));
  });

  app.get('/api/v1/clients/:id', (req, res) => {
    const client = getClient(req, res);
    if (client) return res.status(200).send(client);
  });

  app.put('/api/v1/clients/:id', (req, res) => {
    const client = getClient(req, res);
    if (!client) return;
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).send(invalid('Invalid request.', 'A JSON object is required.'));
    }
    const status = body.status === undefined ? client.status : body.status;
    if (!statuses.includes(status)) {
      return res.status(400).send(invalid('Invalid status provided.', 'Status can only be one of the following: [backlog | in-progress | complete].'));
    }
    if (body.priority !== undefined && (!Number.isSafeInteger(body.priority) || body.priority < 1)) {
      return res.status(400).send(invalid('Invalid priority provided.', 'Priority must be a positive integer.'));
    }
    const result = moveClient(client, status, body.priority);
    if (result.error) return res.status(result.status).send(result.error);
    return res.status(200).send(result.clients);
  });

  return app;
}

module.exports = createApp;
