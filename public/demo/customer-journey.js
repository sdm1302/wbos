'use strict';

function sectionLabel(name) {
  return name === 'Quotes' ? 'Price Quotes' : name;
}

function goSection(name) {
  section = name;
  location.hash = encodeURIComponent(name);
  render();
}

function journeyButton(label, action, key = '', primary = false) {
  return '<button type="button" class="' + (primary ? 'act' : 'sub') +
    '" data-journey="' + esc(action) + '" data-id="' + esc(key) + '">' + esc(label) + '</button>';
}

function saveJourney() {
  localStorage.setItem(storageKey, JSON.stringify(data));
  render();
}

function storyMode() {
  return new URLSearchParams(location.search).has('story');
}

function recipientId() {
  return new URLSearchParams(location.search).get('quote');
}

function prepareStory() {
  if (data.story) return;
  const person = data.contacts[0];
  data.story = {person: person.id, quote: data.quotes[0].id, step: 0};
  data.messages = data.messages.filter(message => message.contact_id !== person.id);
  addConversationEvent(person.id, 'outgoing', 'Hi Mira, your Spring partner pricing is ready for our wholesale starter collection. Would you like a price quote?');
}

function addConversationEvent(person, direction, body) {
  data.messages.push({id: id(), contact_id: person, direction, body,
    status: direction === 'incoming' ? 'received' : 'sent', created_at: new Date().toISOString()});
}

function attentionQueue() {
  const latest = new Map();
  for (const message of data.messages) {
    if (message.direction !== 'note') latest.set(message.contact_id, message);
  }
  const rows = [];
  const row = (title, action) => '<div class="line row"><strong>' + esc(title) + '</strong>' + action + '</div>';
  for (const task of data.tasks.filter(t => !t.done && t.due <= day()).sort((a,b) => a.due.localeCompare(b.due))) {
    rows.push(row((task.due < day() ? 'Overdue' : 'Due today') + ' · ' + task.title + ' · ' + contact(task.contact_id)?.name, btn('Complete', 'complete', task.id, true)));
  }
  for (const q of data.quotes.filter(q => q.status === 'Shared' && q.valid_until >= day() && q.valid_until <= day(2))) {
    rows.push(row(q.customer_name + ' · Quote expires ' + showDate(q.valid_until), btn('Review quote','quoteStatus',q.id,true)));
  }
  for (const message of latest.values()) {
    if (message.direction === 'incoming') rows.push(row(contact(message.contact_id)?.name + ' is waiting for a reply', btn('Open conversation','thread',message.contact_id,true)));
  }
  return panel('Needs attention', rows.slice(0,5).join('') + (rows.length > 5 ? '<details><summary>Show ' + (rows.length - 5) + ' more</summary>' + rows.slice(5).join('') + '</details>' : '') || empty('All caught up.'));
}

const firstTaskPaths = {
  enquiry: [['Open a conversation','Inbox'], ['Reply to the customer','reply']],
  follow: [['Choose a customer and schedule a follow-up','task'], ['Review your follow-ups','Follow-ups']],
  offer: [['Import a lead list and map its columns','importLeads'], ['Write and preview an offer','fromList'], ['Review your draft audience','reviewOffer']]
};

function firstTasks() {
  const guide = data.guide;
  const step = firstTaskPaths[guide?.path]?.[guide.index];
  const buttons = step
    ? '<p>Step ' + (guide.index + 1) + ' of ' + firstTaskPaths[guide.path].length + '</p>' +
      journeyButton(step[0], 'continueGuide', '', true) + ' ' + journeyButton('Choose another task','clearGuide')
    : '<div class="row">' + journeyButton('Handle an enquiry','guide','enquiry') + journeyButton('Follow up with leads','guide','follow') + journeyButton('Send a personalised offer','guide','offer') + '</div>';
  return panel(guide?.done ? 'First task complete' : 'What would you like to do first?', buttons);
}

function customerContext(person) {
  const details = columns().filter(d => person.field_values?.[d.field_key]);
  const quotes = data.quotes.filter(q => q.contact_id === person.id).slice().reverse();
  const tasksDue = data.tasks.filter(t => !t.done && t.contact_id === person.id);
  return panel('Customer details', '<p>' + esc(person.name) + ' · ' + esc(person.owner_name || 'Unassigned') + '</p>' +
    details.map(d => '<div class="line"><strong>' + esc(d.label) + '</strong> · ' + esc(person.field_values[d.field_key]) + '</div>').join('') +
    tasksDue.map(t => '<p>Follow up · ' + esc(t.title) + ' · ' + esc(showDate(t.due)) + '</p>').join('') +
    (quotes[0] ? '<div class="row">' + btn('Latest quote · '+money(quotes[0].total_minor, quotes[0].currency),'quoteStatus',quotes[0].id,true) + quoteShareAction(quotes[0]) + '</div>' : '') +
    btn('Create price quote','quote',person.id,true));
}

function campaignRepair(campaign) {
  const blocked = campaignCandidates(campaign).filter(p => p.consent && missingFields(campaign,p).length);
  const when = scheduleText(campaign);
  let html = '<p><strong>' + pendingCampaign(campaign).length + ' recipients remaining</strong> · ' + esc(when) + '</p>';
  if (!blocked.length) return html;
  return html + '<details><summary>Fix missing customer fields (' + blocked.length + ')</summary>' +
    blocked.map(p => '<div class="line"><strong>' + esc(p.name) + '</strong>' + [...new Set(missingFields(campaign,p))].map(binding => {
      const key = binding.slice(7);
      return '<label>' + esc(columns().find(d => d.field_key === key)?.label || key) +
        '<input maxlength="200" data-repair-person="' + esc(p.id) + '" data-repair-key="' + esc(key) + '"></label>';
    }).join('') + '</div>').join('') + journeyButton('Save fields and refresh audience','repair',campaign.id) + '</details>';
}

function quoteShareAction(q) {
  if (q.status === 'Draft') return journeyButton('Share in demo inbox','share',q.id);
  return q.status === 'Shared' || q.shared_at ? quoteLink(q, 'Open customer view') : '';
}

function quoteLink(q, label) {
  const url = new URL(location.href);
  url.searchParams.set('quote', q.id);
  url.hash = '';
  return '<a class="sub journey-link" href="' + esc(url.href) + '">' + esc(label) + '</a>';
}

function shareQuote(q) {
  if (q.status !== 'Draft' || q.valid_until < day()) throw Error('Choose a current draft quote.');
  q.status = 'Shared';
  q.shared_at = new Date().toISOString();
  addConversationEvent(q.contact_id, 'outgoing', 'Here is your price quote for ' + money(q.total_minor,q.currency) + ', valid until ' + showDate(q.valid_until) + '.');
  data.messages.at(-1).quote_id = q.id;
}

function renderRecipient() {
  const key = recipientId();
  if (!key) return false;
  document.body.classList.add('recipient');
  const q = data.quotes.find(q => q.id === key && (q.shared_at || q.status === 'Shared'));
  const back = new URL(location.href);
  back.searchParams.delete('quote');
  back.searchParams.set('side','business');
  if (q) back.searchParams.set('contact',q.contact_id);
  back.hash = 'Inbox';
  $('business').textContent = data.business;
  $('mode').textContent = 'Customer preview · This browser only';
  const returnLink = '<p><a href="' + esc(back.href) + '">Return to demo inbox</a></p>';
  if (!q) {
    view.innerHTML = panel('Price quote unavailable',empty('Open a shared sample quote in the browser where it was created.')) + returnLink;
    return true;
  }
  selected = q.contact_id;
  const canAccept = q.status === 'Shared' && q.valid_until >= day();
  const lines = q.items.map(i => '<div class="line row"><span>' + esc(i.name) + '<br><small>' + esc(i.quantity) + ' × ' +
    esc(money(i.unit_minor,q.currency)) + '</small></span><strong>' + esc(money(i.quantity*i.unit_minor,q.currency)) + '</strong></div>').join('');
  view.innerHTML = panel('Your price quote', '<p>Prepared for ' + esc(q.customer_name) + '</p>' + lines +
    '<div class="line row"><strong>Total</strong><b class="money">' + esc(money(q.total_minor,q.currency)) + '</b></div><p>Valid until ' +
    esc(showDate(q.valid_until)) + ' · ' + esc(q.status === 'Shared' && !canAccept ? 'Expired' : q.status) + '</p>' +
    (canAccept ? journeyButton('Accept quote','accept',q.id,true) : '') +
    '<label>Your message<textarea id="quote-message" maxlength="2000" placeholder="Ask about an item or describe a change"></textarea></label><div class="row">' +
    (canAccept ? journeyButton('Request a change','requestChange',q.id) : '') + journeyButton('Ask a question','question',q.id) + '</div>' +
    (q.last_response ? '<p role="status">' + esc(q.last_response) + '</p>' : '')) + returnLink;
  return true;
}

function storyControls() {
  const stage = data.story.step;
  const q = data.quotes.find(q => q.id === data.story.quote);
  const person = contact(data.story.person);
  const phone = new URLSearchParams(location.search).get('side') === 'phone';
  const steps = ['Read the offer on Mira’s phone.', 'Answer Mira’s question in the business inbox.', 'Share the price quote with Mira.', 'Open the quote on Mira’s phone and request a change.', 'Read Mira’s response in the inbox.'];
  const thread = data.messages.filter(m => m.contact_id === person.id && m.direction !== 'note');
  const phoneView = '<div class="journey-phone"><strong>' + esc(data.business) + '</strong>' + thread.map(m =>
    '<p class="bubble ' + (m.direction === 'incoming' ? 'outgoing' : 'incoming') + '">' + esc(m.body) + '</p>').join('') +
    (stage === 0 ? journeyButton('Ask about installation','storyAsk','',true) : stage >= 3 ? quoteLink(q,'View price quote') : '') + '</div>';
  const businessAction = stage === 1 ? journeyButton('Answer Mira','storyAnswer','',true) :
    stage === 2 ? journeyButton('Share price quote','share',q.id,true) : '';
  return panel('Mira’s enquiry', '<p>' + esc(steps[stage]) + '</p><div class="row">' +
    journeyButton('Mira’s phone','side','phone',phone) + journeyButton('Business inbox','side','business',!phone) + '</div>' +
    (phone ? phoneView : businessAction));
}

function afterJourneySave(b) {
  if (storyMode() && data.story.step === 1 && b.action === 'reply' && b.contact_id === data.story.person) data.story.step = 2;
  const guide = data.guide;
  const step = firstTaskPaths[guide?.path]?.[guide.index];
  if (step && (step[1] === b.action || (step[1] === 'fromList' && b.action === 'campaign'))) {
    if (b.action === 'importLeads') guide.list = b.id;
    if (b.action === 'campaign') guide.campaign = b.id || data.campaigns.at(-1).id;
    guide.index++;
    guide.done = guide.index === firstTaskPaths[guide.path].length;
    goSection('Overview');
  }
  saveJourney();
}

async function handleJourney(button) {
  const {journey: action, id: key} = button.dataset;
  const quote = data.quotes.find(q => q.id === key);
  if (action === 'guide' || action === 'clearGuide') {
    data.guide = action === 'guide' ? {path:key,index:0} : null;
    saveJourney();
    if (data.guide) await continueGuide();
  } else if (action === 'finishReview') {
    data.guide.index++;
    data.guide.done = true;
    dialog.close();
    goSection('Overview');
    saveJourney();
  } else if (action === 'continueGuide') {
    await continueGuide();
  } else if (action === 'repair') {
    for (const input of document.querySelectorAll('[data-repair-person]')) {
      const person = contact(input.dataset.repairPerson);
      if (person.consent && input.value.trim()) {
        person.field_values ??= {};
        person.field_values[input.dataset.repairKey] = input.value.trim();
      }
    }
    saveJourney();
    dialog.close();
    if (data.guide?.campaign === key && !data.guide.done && data.campaigns.find(c => c.id === key)?.state === 'Draft') openDraftReview(key);
    else edit('audience',key);
  } else if (action === 'share') {
    shareQuote(quote);
    if (storyMode() && key === data.story.quote) data.story.step = 3;
    saveJourney();
    $('flash').textContent = 'Price quote shared in the demo conversation.';
  } else if (['accept','requestChange','question'].includes(action)) {
    if (action !== 'question' && (quote.status !== 'Shared' || quote.valid_until < day())) throw Error('This quote is no longer open.');
    const message = $('quote-message').value.trim();
    if (action !== 'accept' && !message) throw Error('Write a message for the business first.');
    const body = action === 'accept' ? 'I accept the price quote.' : (action === 'requestChange' ? 'Requested change: ' : 'Question: ') + message;
    if (action === 'accept') quote.status = 'Accepted';
    quote.last_response = body;
    addConversationEvent(quote.contact_id,'incoming',body);
    if (storyMode() && key === data.story.quote) data.story.step = 4;
    saveJourney();
    $('flash').textContent = 'Your response is in the demo inbox.';
  } else if (action === 'side') {
    const url = new URL(location.href);
    url.searchParams.set('side',key);
    history.replaceState(null,'',url);
    selected = data.story.person;
    goSection('Inbox');
  } else if (action === 'storyAsk' && data.story.step === 0) {
    addConversationEvent(data.story.person,'incoming','Does my scheme include installation?');
    data.story.step = 1;
    saveJourney();
  } else if (action === 'storyAnswer') {
    edit('reply',data.story.person);
    $('form').elements.body.value = 'Your scheme covers the collection. Installation is separate. I can send you an itemised price quote.';
  }
}

function openDraftReview(key) {
  edit('audience',key);
  $('save').hidden = true;
  $('fields').insertAdjacentHTML('beforeend', '<p>A draft can be activated from Campaigns after review.</p>' +
    journeyButton('Finish review','finishReview','',true));
}

async function continueGuide() {
  const guide = data.guide;
  const action = firstTaskPaths[guide.path][guide.index][1];
  if (action === 'reviewOffer') {
    openDraftReview(guide.campaign);
  } else if (sections.includes(action)) {
    guide.index++;
    guide.done = guide.index === firstTaskPaths[guide.path].length;
    goSection(action);
    saveJourney();
  } else {
    if (action === 'fromList') await fetchTemplates();
    edit(action, action === 'fromList' ? guide.list : action === 'reply' ? selected || data.contacts[0]?.id : '');
  }
}

