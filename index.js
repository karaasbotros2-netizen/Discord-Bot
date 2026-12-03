require("dotenv").config();
const fs = require("fs");
const path = require("path");

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits
} = require("discord.js");

const token = process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_TOKEN;
const auditLogChannelId = "1575325257147875348";
const flightRequestChannelId = "1575299636673912932";
const projectFlightBoardMarker = "Ryanair | ATC24 Project Flight Selections";
const ptfsBoardMarker = "Ryanair | PTFS Flight Selections";
const flightPlansFile = path.join(__dirname, "flightplans.json");
const flightLogsFile = path.join(__dirname, "flightlogs.json");
const dmHistoryFile = path.join(__dirname, "dmhistory.json");
const flightPlans = new Map();
let flightLogs = [];
let dmHistory = [];
let flightBoardUpdateQueue = Promise.resolve();

if (!token) {
  console.error("Missing DISCORD_BOT_TOKEN. Add your bot token to the .env file.");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const logFlightCommand = new SlashCommandBuilder()
  .setName("logflight")
  .setDescription("Log a Ryanair | ATC24 flight")
  .addStringOption(option =>
    option
      .setName("departure-icao")
      .setDescription("Departure airport ICAO code")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("arrival-icao")
      .setDescription("Arrival airport ICAO code")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("aircraft-type")
      .setDescription("Aircraft type")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("callsign")
      .setDescription("Flight callsign")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("flight-time")
      .setDescription("Flight time in HH:MM format")
      .setMinLength(5)
      .setMaxLength(5)
      .setRequired(true)
  )
  .addAttachmentOption(option =>
    option
      .setName("image")
      .setDescription("Image of the flight")
      .setRequired(true)
  );

const fileFlightCommand = new SlashCommandBuilder()
  .setName("fileflight")
  .setDescription("File a flight plan")
  .addStringOption(option =>
    option
      .setName("callsign")
      .setDescription("Flight callsign")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("departure-icao")
      .setDescription("Departure airport ICAO code")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("arrival-icao")
      .setDescription("Arrival airport ICAO code")
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName("aircraft-type")
      .setDescription("Aircraft type")
      .setRequired(true)
  );

const historyCommand = new SlashCommandBuilder()
  .setName("history")
  .setDescription("View filed and completed flight history")
  .addUserOption(option =>
    option
      .setName("user")
      .setDescription("User whose flight history to view")
      .setRequired(false)
  );

function normalizeFlightValue(value) {
  return String(value).trim().toUpperCase();
}

function flightPlanKey(guildId, userId, callsign) {
  return `${guildId}:${userId}:${normalizeFlightValue(callsign)}`;
}

function loadFlightPlans() {
  try {
    const savedPlans = JSON.parse(fs.readFileSync(flightPlansFile, "utf8"));
    for (const plan of savedPlans) {
      flightPlans.set(
        flightPlanKey(plan.guildId, plan.userId, plan.callsign),
        plan
      );
    }
  } catch (error) {
    console.error("Failed to load filed flight plans:", error);
  }
}

function saveFlightPlans() {
  fs.writeFileSync(flightPlansFile, JSON.stringify([...flightPlans.values()], null, 2));
}

function loadFlightLogs() {
  try {
    flightLogs = JSON.parse(fs.readFileSync(flightLogsFile, "utf8"));
  } catch (error) {
    console.error("Failed to load flight logs:", error);
  }
}

function saveFlightLogs() {
  fs.writeFileSync(flightLogsFile, JSON.stringify(flightLogs, null, 2));
}

function loadDmHistory() {
  try {
    const savedHistory = JSON.parse(fs.readFileSync(dmHistoryFile, "utf8"));
    if (!Array.isArray(savedHistory)) {
      throw new Error("DM history file must contain an array.");
    }
    dmHistory = savedHistory;
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Failed to load DM history:", error);
    }
  }
}

function saveDmHistory() {
  fs.writeFileSync(dmHistoryFile, JSON.stringify(dmHistory, null, 2));
}

loadFlightPlans();
loadFlightLogs();
loadDmHistory();

const projectFlightRoutes = [
  { id: "01", from: "EGKK", to: "EGFF", destination: "Cardiff" },
  { id: "02", from: "EGKK", to: "EGLC", destination: "London City" },
  { id: "03", from: "EGKK", to: "LPMA", destination: "Madeira" },
  { id: "04", from: "EGKK", to: "LEMH", destination: "Menorca" },
  { id: "05", from: "EGKK", to: "LCLK", destination: "Larnaca" },
  { id: "06", from: "EGKK", to: "LPMA", destination: "Madeira" },
  { id: "07", from: "EGFF", to: "EGKK", destination: "Cardiff" },
  { id: "08", from: "EGLC", to: "EGKK", destination: "London City" },
  { id: "09", from: "LPMA", to: "EGKK", destination: "Madeira" },
  { id: "10", from: "LEMH", to: "EGKK", destination: "Menorca" },
  { id: "11", from: "LCLK", to: "EGKK", destination: "Larnaca" },
  { id: "12", from: "LPMA", to: "EGKK", destination: "Madeira" }
];

const projectFlightAirportNames = {
  EGKK: "London Gatwick",
  EGFF: "Cardiff",
  EGLC: "London City",
  LPMA: "Madeira",
  LEMH: "Menorca",
  LCLK: "Larnaca"
};

const ptfsRoutes = [
  { id: "01", from: "IPPH", to: "IRFD", destination: "Perth to Greater Rockford" },
  { id: "02", from: "IRFD", to: "IPPH", destination: "Greater Rockford to Perth" },
  { id: "03", from: "IPPH", to: "ILAR", destination: "Perth to Larnaca" },
  { id: "04", from: "ILAR", to: "IPPH", destination: "Larnaca to Perth" },
  { id: "05", from: "IPPH", to: "IKFL", destination: "Perth to Keflavik" },
  { id: "06", from: "IKFL", to: "IPPH", destination: "Keflavik to Perth" },
  { id: "07", from: "IPPH", to: "IZOL", destination: "Perth to Izolirani" },
  { id: "08", from: "IZOL", to: "IPPH", destination: "Izolirani to Perth" },
  { id: "09", from: "IPPH", to: "ITKO", destination: "Perth to Tokyo" },
  { id: "10", from: "ITKO", to: "IPPH", destination: "Tokyo to Perth" },
  { id: "11", from: "IPPH", to: "ISAU", destination: "Perth to Southampton" },
  { id: "12", from: "ISAU", to: "IPPH", destination: "Southampton to Perth" }
];

const ptfsAirportNames = {
  IPPH: "Perth",
  IRFD: "Greater Rockford",
  IZOL: "Izolirani",
  ITKO: "Tokyo",
  ISAU: "Southampton",
  IKFL: "Keflavik",
  ILAR: "Larnaca"
};

function airportLabel(code, airportNames) {
  return airportNames?.[code] ? `${airportNames[code]} (${code})` : code;
}

function flightRouteLabel(flight, airportNames) {
  return `${airportLabel(flight.from, airportNames)} → ${airportLabel(flight.to, airportNames)}`;
}

function flightBoardEmbed(marker, footer, routes, signups = new Map(), airportNames) {
  return new EmbedBuilder()
    .setColor(0x003399)
    .setTitle(marker)
    .setDescription(
      "Choose one or more flights with the buttons. Click a selected flight again to remove your signup."
    )
    .addFields(
      routes.map(flight => {
        const pilots = [...(signups.get(flight.id) ?? [])].map(userId => `<@${userId}>`);
        return {
          name: `${flight.id}. ${flightRouteLabel(flight, airportNames)}`,
          value: `${airportNames ? "" : `${flight.destination} · `}${pilots.join(", ") || "No pilots signed up"}`,
          inline: true
        };
      })
    )
    .setFooter({ text: footer });
}

function flightBoardComponents(boardKey, routes, airportNames) {
  const rows = [];
  for (let index = 0; index < routes.length; index += 4) {
    const buttons = routes.slice(index, index + 4).map(flight =>
      new ButtonBuilder()
        .setCustomId(`flight_signup_${boardKey}_${flight.id}`)
        .setLabel(`${flight.id} ${flightRouteLabel(flight, airportNames)}`)
        .setStyle(ButtonStyle.Primary)
    );
    rows.push(new ActionRowBuilder().addComponents(buttons));
  }
  return rows;
}

function readFlightSignups(message, routes) {
  const signups = new Map();
  const fields = message.embeds[0]?.fields ?? [];

  for (const flight of routes) {
    const field = fields.find(item => item.name.startsWith(`${flight.id}.`));
    const userIds = [...(field?.value ?? "").matchAll(/<@!?(\d+)>/g)].map((match) => match[1]);
    signups.set(flight.id, new Set(userIds));
  }

  return signups;
}

async function ensureFlightBoard(readyClient, marker, footer, boardKey, routes, airportNames) {
  try {
    const channel =
      readyClient.channels.cache.get(flightRequestChannelId) ??
      (await readyClient.channels.fetch(flightRequestChannelId));

    if (!channel?.isTextBased() || typeof channel.send !== "function" || !channel.messages) {
      throw new Error(`Flight request channel ${flightRequestChannelId} is unavailable.`);
    }

    const auditChannel =
      readyClient.channels.cache.get(auditLogChannelId) ??
      (await readyClient.channels.fetch(auditLogChannelId));
    if (!auditChannel || channel.guildId !== auditChannel.guildId) {
      throw new Error("The flight request and audit log channels must be in the same server.");
    }

    const recentMessages = await channel.messages.fetch({ limit: 100 });
    const boardMessage = recentMessages.find(
      message =>
        message.author.id === readyClient.user.id &&
        message.embeds.some(embed => embed.title === marker)
    );

    if (boardMessage) {
      const currentFields = boardMessage.embeds[0]?.fields ?? [];
      const routesMatch =
        currentFields.length === routes.length &&
        currentFields.every(
          (field, index) =>
            field.name === `${routes[index].id}. ${flightRouteLabel(routes[index], airportNames)}`
        );
      const currentSignups = routesMatch ? readFlightSignups(boardMessage, routes) : new Map();
      const buttonCount = boardMessage.components.reduce(
        (total, row) => total + row.components.length,
        0
      );
      if (!routesMatch || buttonCount !== routes.length) {
        await boardMessage.edit({
          embeds: [flightBoardEmbed(marker, footer, routes, currentSignups, airportNames)],
          components: flightBoardComponents(boardKey, routes, airportNames)
        });
      }
    } else {
      await channel.send({
        embeds: [flightBoardEmbed(marker, footer, routes, new Map(), airportNames)],
        components: flightBoardComponents(boardKey, routes, airportNames)
      });
    }
  } catch (error) {
    console.error("Failed to publish the flight selection board:", error);
  }
}

async function handleFlightSignup(interaction, marker, footer, boardKey, routes, flight, airportNames) {
  if (interaction.channelId !== flightRequestChannelId) {
    await interaction.reply({
      content: "This flight board is only active in the flight-request channel.",
      ephemeral: true
    });
    return;
  }

  await interaction.deferUpdate();
  flightBoardUpdateQueue = flightBoardUpdateQueue
    .then(async () => {
      const message = await interaction.channel.messages.fetch(interaction.message.id);
      const signups = readFlightSignups(message, routes);
      const pilots = signups.get(flight.id);
      const alreadySignedUp = pilots.has(interaction.user.id);

      if (alreadySignedUp) {
        pilots.delete(interaction.user.id);
      } else {
        pilots.add(interaction.user.id);
      }

      await message.edit({
        embeds: [flightBoardEmbed(marker, footer, routes, signups, airportNames)],
        components: flightBoardComponents(boardKey, routes, airportNames)
      });

      const flightLabel = flightRouteLabel(flight, airportNames);
      await interaction.followUp({
        content: alreadySignedUp
          ? `You removed your signup for Flight ${flight.id}: ${flightLabel}.`
          : `You signed up for Flight ${flight.id}: ${flightLabel}. You can select more flights.`,
        ephemeral: true
      });

      await sendAuditLog(
        interaction.guildId,
        auditEmbed("Flight Signup Updated", [
          { name: "User", value: `<@${interaction.user.id}> (${interaction.user.tag})` },
          { name: "Flight", value: `${flight.id}: ${flight.from} → ${flight.to}` },
          { name: "Action", value: alreadySignedUp ? "Removed signup" : "Signed up" },
          { name: "Channel", value: `<#${flightRequestChannelId}>` }
        ])
      );
    })
    .catch(async error => {
      console.error("Failed to update a flight signup:", error);
      try {
        await interaction.followUp({
          content: "Sorry, your flight signup could not be updated.",
          ephemeral: true
        });
      } catch (followUpError) {
        console.error("Failed to notify the user about the signup error:", followUpError);
      }
    });

  await flightBoardUpdateQueue;
}

function truncate(value, limit = 1024) {
  const text = String(value || "*None*");
  return text.length > limit ? `${text.slice(0, limit - 3)}...` : text;
}

function messageAttachments(message) {
  if (!message.attachments.size) {
    return message.partial ? "Unavailable (message was not cached)" : "*None*";
  }

  return truncate(
    [...message.attachments.values()]
      .map(attachment => {
        const type = attachment.contentType ? ` (${attachment.contentType})` : "";
        return `${attachment.name ?? "attachment"}${type}: ${attachment.url}`;
      })
      .join("\n")
  );
}

function messageAuthor(message) {
  const author = message.author;
  return author ? `<@${author.id}> (${author.tag})` : "Unknown (message not cached)";
}

function auditEmbed(title, fields) {
  return new EmbedBuilder()
    .setColor(0x003399)
    .setTitle(title)
    .addFields(fields.map(field => ({ ...field, value: truncate(field.value) })))
    .setTimestamp();
}

async function sendAuditLog(guildId, embed) {
  try {
    const channel =
      client.channels.cache.get(auditLogChannelId) ??
      (await client.channels.fetch(auditLogChannelId));

    if (!channel?.isTextBased() || typeof channel.send !== "function") {
      throw new Error(`Audit log channel ${auditLogChannelId} is unavailable or not text-based.`);
    }

    if (guildId && channel.guildId !== guildId) {
      throw new Error(
        `Audit log channel ${auditLogChannelId} is not in the source guild ${guildId}.`
      );
    }

    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  } catch (error) {
    console.error("Failed to send an audit log:", error);
  }
}

function interactionOptionSummary(option) {
  if (option.options?.length) {
    return `${option.name}: ${option.options.map(interactionOptionSummary).join(", ")}`;
  }

  if (option.attachment) {
    return `${option.name}: ${option.attachment.name ?? "attachment"} (${option.attachment.url})`;
  }

  const value =
    option.value ??
    option.user?.tag ??
    option.role?.name ??
    option.channel?.name ??
    "Not available";
  return `${option.name}: ${value}`;
}

async function logDeletedMessage(message) {
  if (!message.guildId || message.author?.bot) {
    return;
  }

  await sendAuditLog(
    message.guildId,
    auditEmbed("Message Deleted", [
      { name: "User", value: messageAuthor(message) },
      { name: "Channel", value: `<#${message.channelId}>` },
      { name: "Message ID", value: message.id },
      {
        name: "Original message",
        value: message.partial ? "Unavailable (message was not cached)" : message.content
      },
      { name: "Attachments (including images)", value: messageAttachments(message) }
    ])
  );
}

client.once("clientReady", async readyClient => {
  try {
    const rest = new REST({ version: "10" }).setToken(token);
    await rest.put(Routes.applicationCommands(readyClient.user.id), {
      body: [logFlightCommand.toJSON(), fileFlightCommand.toJSON(), historyCommand.toJSON()]
    });
    console.log(`Logged in as ${readyClient.user.tag}; /logflight, /fileflight, and /history are registered.`);
    await ensureFlightBoard(
      readyClient,
      projectFlightBoardMarker,
      "Ryanair | ATC24 Project Flight sign-ups",
      "pf",
      projectFlightRoutes,
      projectFlightAirportNames
    );
    await ensureFlightBoard(
      readyClient,
      ptfsBoardMarker,
      "Ryanair | PTFS flight sign-ups",
      "ptfs",
      ptfsRoutes,
      ptfsAirportNames
    );
  } catch (error) {
    console.error("Failed to register /logflight:", error);
    process.exitCode = 1;
    await readyClient.destroy();
  }
});

client.on("interactionCreate", async interaction => {
  if (interaction.isButton()) {
    const projectFlight = projectFlightRoutes.find(
      route => interaction.customId === `flight_signup_pf_${route.id}`
    );
    if (projectFlight) {
      await handleFlightSignup(
        interaction,
        projectFlightBoardMarker,
        "Ryanair | ATC24 Project Flight sign-ups",
        "pf",
        projectFlightRoutes,
        projectFlight,
        projectFlightAirportNames
      );
      return;
    }

    const ptfsFlight = ptfsRoutes.find(
      route => interaction.customId === `flight_signup_ptfs_${route.id}`
    );
    if (ptfsFlight) {
      await handleFlightSignup(
        interaction,
        ptfsBoardMarker,
        "Ryanair | PTFS flight sign-ups",
        "ptfs",
        ptfsRoutes,
        ptfsFlight,
        ptfsAirportNames
      );
    }
    return;
  }

  if (!interaction.isChatInputCommand()) {
    return;
  }

  if (interaction.guildId) {
    await sendAuditLog(
      interaction.guildId,
      auditEmbed("Slash Command Used", [
        { name: "User", value: `<@${interaction.user.id}> (${interaction.user.tag})` },
        { name: "Command", value: `/${interaction.commandName}` },
        { name: "Channel", value: `<#${interaction.channelId}>` },
        {
          name: "Options",
          value: interaction.options.data.map(interactionOptionSummary).join("\n") || "*None*"
        }
      ])
    );
  }

  if (interaction.commandName === "history") {
    const selectedUser = interaction.options.getUser("user") ?? interaction.user;
    const records = flightLogs
      .filter(record =>
        record.guildId === interaction.guildId && record.userId === selectedUser.id
      )
      .sort((first, second) => String(second.loggedAt).localeCompare(String(first.loggedAt)))
      .slice(0, 10);

    if (!records.length) {
      await interaction.reply({
        content: `No logged flights found for <@${selectedUser.id}>.`,
        ephemeral: interaction.user.id !== selectedUser.id
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x003399)
      .setTitle(`Flight History - ${selectedUser.tag}`)
      .setDescription(records.map((record, index) =>
        `${index + 1}. ${record.callsign}: ${record.departureIcao} → ${record.arrivalIcao} · ${record.aircraftType} · ${record.flightTime}`
      ).join("\n"))
      .setFooter({ text: `Showing ${records.length} most recent logged flight${records.length === 1 ? "" : "s"}` })
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (interaction.commandName === "fileflight") {
    const callsign = normalizeFlightValue(interaction.options.getString("callsign", true));
    const departureIcao = normalizeFlightValue(interaction.options.getString("departure-icao", true));
    const arrivalIcao = normalizeFlightValue(interaction.options.getString("arrival-icao", true));
    const aircraftType = normalizeFlightValue(interaction.options.getString("aircraft-type", true));

    const plan = {
      guildId: interaction.guildId,
      userId: interaction.user.id,
      callsign,
      departureIcao,
      arrivalIcao,
      aircraftType
    };

    flightPlans.set(flightPlanKey(plan.guildId, plan.userId, plan.callsign), plan);
    saveFlightPlans();

    const embed = new EmbedBuilder()
      .setColor(0x003399)
      .setTitle("Flight Plan Filed")
      .addFields(
        { name: "Callsign", value: callsign, inline: true },
        { name: "Departure ICAO", value: departureIcao, inline: true },
        { name: "Arrival ICAO", value: arrivalIcao, inline: true },
        { name: "Aircraft Type", value: aircraftType, inline: true },
        { name: "Filed By", value: `<@${interaction.user.id}>`, inline: true }
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (interaction.commandName !== "logflight") {
    return;
  }

  const callsign = normalizeFlightValue(interaction.options.getString("callsign", true));
  const departureIcao = normalizeFlightValue(interaction.options.getString("departure-icao", true));
  const arrivalIcao = normalizeFlightValue(interaction.options.getString("arrival-icao", true));
  const aircraftType = normalizeFlightValue(interaction.options.getString("aircraft-type", true));
  const filedPlan = flightPlans.get(
    flightPlanKey(interaction.guildId, interaction.user.id, callsign)
  );

  if (
    !filedPlan ||
    filedPlan.departureIcao !== departureIcao ||
    filedPlan.arrivalIcao !== arrivalIcao ||
    filedPlan.aircraftType !== aircraftType
  ) {
    await interaction.reply({
      content:
        "You cannot log this flight until you file a matching `/fileflight` plan with this callsign, departure ICAO, arrival ICAO, and aircraft type.",
      ephemeral: true
    });
    return;
  }

  const image = interaction.options.getAttachment("image", true);
  if (!image.contentType?.startsWith("image/")) {
    await interaction.reply({
      content: "Please attach a valid image for the flight log.",
      ephemeral: true
    });
    return;
  }

  const flightTime = interaction.options.getString("flight-time", true);
  if (!/^\d{2}:[0-5]\d$/.test(flightTime)) {
    await interaction.reply({
      content: "Please enter the flight time in HH:MM format, with minutes from 00 to 59.",
      ephemeral: true
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x003399)
    .setTitle("Ryanair | ATC24 Flight Log")
    .addFields(
      { name: "Departure ICAO", value: departureIcao, inline: true },
      { name: "Arrival ICAO", value: arrivalIcao, inline: true },
      { name: "Aircraft Type", value: aircraftType, inline: true },
      { name: "Callsign", value: callsign, inline: true },
      { name: "Flight Time", value: flightTime, inline: true }
    )
    .setImage(image.url)
    .setTimestamp();

  flightLogs.push({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    callsign,
    departureIcao,
    arrivalIcao,
    aircraftType,
    flightTime,
    imageUrl: image.url,
    loggedAt: new Date().toISOString()
  });
  saveFlightLogs();

  await interaction.reply({ embeds: [embed] });
});

client.on("messageUpdate", async (oldMessage, newMessage) => {
  if (!newMessage.guildId || newMessage.author?.bot) {
    return;
  }

  await sendAuditLog(
    newMessage.guildId,
    auditEmbed("Message Edited", [
      { name: "User", value: messageAuthor(newMessage) },
      { name: "Channel", value: `<#${newMessage.channelId}>` },
      { name: "Message ID", value: newMessage.id },
      {
        name: "Original message",
        value: oldMessage.partial ? "Unavailable (message was not cached)" : oldMessage.content
      },
      {
        name: "New message",
        value: newMessage.partial ? "Unavailable (message was not cached)" : newMessage.content
      },
      { name: "Original attachments", value: messageAttachments(oldMessage) },
      { name: "New attachments", value: messageAttachments(newMessage) }
    ])
  );
});

client.on("messageCreate", async message => {
  if (message.author.bot || !message.guild) {
    return;
  }

  if (/^\?dmhistory(?:\s|$)/i.test(message.content)) {
    if (!message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) {
      await message.reply({
        content: "You need the Manage Messages permission to use `?dmhistory`.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    const records = dmHistory
      .filter(record => record.guildId === message.guild.id)
      .slice(-10)
      .reverse();
    if (!records.length) {
      await message.reply({
        content: "There are no recorded DMs for this server.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x003399)
      .setTitle("Recent DM History")
      .setDescription(`Showing the ${records.length} most recent successful DMs for this server.`)
      .addFields(records.map(record => ({
        name: `Sent <t:${Math.floor(new Date(record.sentAt).getTime() / 1000)}:f> · To <@${record.recipientId}> · By <@${record.senderId}>`,
        value: record.content.length > 1000 ? `${record.content.slice(0, 997)}...` : record.content
      })));

    try {
      await message.author.send({ embeds: [embed], allowedMentions: { parse: [] } });
    } catch (error) {
      console.error(`Failed to deliver DM history to user ${message.author.id}:`, error);
      await message.reply({
        content: "I couldn't send you the DM history. Please check that your DMs allow messages from this server's bot.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    await message.reply({
      content: "I sent the DM history to you privately.",
      allowedMentions: { repliedUser: false }
    });
    return;
  }

  if (/^\?dm(?:\s|$)/i.test(message.content)) {
    if (!message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) {
      await message.reply({
        content: "You need the Manage Messages permission to use `?dm`.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    const match = message.content.match(/^\?dm\s+(?:<@!?(\d+)>|(\d+))\s+([\s\S]+)$/i);
    const recipientId = match?.[1] ?? match?.[2];
    const dmContent = match?.[3]?.trim();
    if (!recipientId || !dmContent) {
      await message.reply({
        content: "Usage: `?dm <user mention or ID> <message>`.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    let recipient;
    try {
      recipient = await client.users.fetch(recipientId);
      await recipient.send({ content: dmContent, allowedMentions: { parse: [] } });
    } catch (error) {
      console.error(`Failed to DM user ${recipientId}:`, error);
      await message.reply({
        content: "I couldn't send that DM. The user may have DMs disabled or blocked the bot.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    dmHistory.push({
      guildId: message.guild.id,
      recipientId: recipient.id,
      senderId: message.author.id,
      content: dmContent,
      sentAt: new Date().toISOString()
    });
    try {
      saveDmHistory();
    } catch (error) {
      console.error("Failed to save DM history:", error);
      await message.reply({
        content: "The DM was sent, but I couldn't save it to the DM history.",
        allowedMentions: { repliedUser: false }
      });
      return;
    }

    await message.reply({
      content: `Sent a DM to <@${recipient.id}>.`,
      allowedMentions: { parse: [], repliedUser: false }
    });
    return;
  }

  if (!/^\?purge(?:\s|$)/i.test(message.content)) {
    return;
  }

  if (!message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) {
    await message.reply({
      content: "You need the Manage Messages permission to use `?purge`.",
      allowedMentions: { repliedUser: false }
    });
    return;
  }

  const match = message.content.match(/^\?purge\s+(\d+)$/i);
  if (!match) {
    await message.reply({
      content: "Usage: `?purge <number>` (1 to 100).",
      allowedMentions: { repliedUser: false }
    });
    return;
  }

  const amount = Number(match[1]);
  if (!Number.isInteger(amount) || amount < 1 || amount > 100) {
    await message.reply({
      content: "Please provide a number from 1 to 100.",
      allowedMentions: { repliedUser: false }
    });
    return;
  }

  try {
    const deleted = await message.channel.bulkDelete(amount, true);
    await message.delete().catch(() => null);

    const confirmation = await message.channel.send({
      content: `Purge completed. Deleted ${deleted.size} message${deleted.size === 1 ? "" : "s"}.`
    });
    setTimeout(() => confirmation.delete().catch(() => null), 3000);
  } catch (error) {
    console.error("Failed to purge messages:", error);
    await message.reply({
      content: "The purge could not be completed. Discord can only bulk-delete messages less than 14 days old.",
      allowedMentions: { repliedUser: false }
    });
  }
});

client.on("messageDelete", logDeletedMessage);

client.on("messageDeleteBulk", async messages => {
  for (const message of messages.values()) {
    await logDeletedMessage(message);
  }
});

client.on("guildMemberUpdate", async (oldMember, newMember) => {
  const changes = [];

  if (oldMember.nickname !== newMember.nickname) {
    changes.push({
      name: "Server nickname",
      value: `Before: ${oldMember.nickname ?? "*None*"}\nAfter: ${newMember.nickname ?? "*None*"}`
    });
  }
  if (oldMember.user.username !== newMember.user.username) {
    changes.push({
      name: "Username",
      value: `Before: ${oldMember.user.username}\nAfter: ${newMember.user.username}`
    });
  }
  if (oldMember.user.globalName !== newMember.user.globalName) {
    changes.push({
      name: "Display name",
      value: `Before: ${oldMember.user.globalName ?? "*None*"}\nAfter: ${newMember.user.globalName ?? "*None*"}`
    });
  }
  if (oldMember.user.avatar !== newMember.user.avatar) {
    changes.push({
      name: "Profile avatar",
      value: `Before: ${oldMember.user.displayAvatarURL()}\nAfter: ${newMember.user.displayAvatarURL()}`
    });
  }
  if (oldMember.avatar !== newMember.avatar) {
    changes.push({
      name: "Server avatar",
      value: `Before: ${oldMember.displayAvatarURL()}\nAfter: ${newMember.displayAvatarURL()}`
    });
  }

  if (!changes.length) {
    return;
  }

  await sendAuditLog(
    newMember.guild.id,
    auditEmbed("Member Profile Updated", [
      { name: "User", value: `<@${newMember.id}> (${newMember.user.tag})` },
      { name: "Channel", value: "Not available for profile changes" },
      ...changes
    ])
  );
});

client.login(token).catch(error => {
  console.error("Failed to log in to Discord:", error);
  process.exitCode = 1;
});
