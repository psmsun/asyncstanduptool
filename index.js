const fastify = require('fastify')({ logger: true });
const path = require('path');

// In-memory data store
let database = {
  teams: {
    teamA: {
      name: 'Team Alpha',
      members: [
        { id: 'mgr1', name: 'Manager Alpha', role: 'manager' },
        { id: 'mem1', name: 'Member Alpha 1', role: 'member' },
        { id: 'mem2', name: 'Member Alpha 2', role: 'member' }
      ],
      entries: []
    },
    teamB: {
      name: 'Team Beta',
      members: [
        { id: 'mgr2', name: 'Manager Beta', role: 'manager' },
        { id: 'mem3', name: 'Member Beta 1', role: 'member' }
      ],
      entries: []
    }
  }
};

function seedIfEmpty() {
  for (const teamId in database.teams) {
    if (database.teams[teamId].entries.length === 0) {
      const today = new Date();
      const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);

      database.teams[teamId].entries.push(
        { userId: 'mem1', message: 'Posted for today', timestamp: today.toISOString(), status: 'posted' },
        { userId: 'mem2', message: 'Missing for today', timestamp: yesterday.toISOString(), status: 'missing' },
        { userId: 'mgr1', message: 'Blocked', timestamp: today.toISOString(), status: 'blocked' }
      );
    }
  }
}

// Seed on boot
seedIfEmpty();

fastify.register(require('@fastify/static'), {
  root: path.join(__dirname, 'public'),
  prefix: '/', 
});

fastify.get('/api/standup/:team', async (request, reply) => {
  const { team } = request.params;
  if (!database.teams[team]) {
    reply.code(404).send({ error: 'Team not found' });
    return;
  }
  return database.teams[team].entries;
});

fastify.post('/api/standup/:team', async (request, reply) => {
  const { team } = request.params;
  if (!database.teams[team]) {
    reply.code(404).send({ error: 'Team not found' });
    return;
  }
  const { userId, message, status } = request.body;
  const update = {
    userId,
    message,
    status: status || 'posted',
    timestamp: new Date().toISOString(),
  };
  database.teams[team].entries.push(update);
  reply.code(201).send(update);
});

const start = async () => {
  try {
    await fastify.listen({ port: 3000 });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

if (require.main === module) {
  start();
}

module.exports = fastify;
