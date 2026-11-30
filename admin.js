
const loginSection = document.getElementById('login-section');
const adminSection = document.getElementById('admin-section');

const loginForm = document.getElementById('login-form');
const passwordInput = document.getElementById('password');
const loginMessage = document.getElementById('login-message');

const addForm = document.getElementById('add-member-form');
const addMessage = document.getElementById('add-message');
const memberList = document.getElementById('member-list');
const membersMessage = document.getElementById('members-message');

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Something went wrong.');
  }

  return data;
}

function showLogin() {
  loginSection.classList.remove('hidden');
  adminSection.classList.add('hidden');
}

function showAdmin() {
  loginSection.classList.add('hidden');
  adminSection.classList.remove('hidden');
  loadMembers();
}

async function checkSession() {
  try {
    const data = await apiRequest('/api/admin/session');

    if (data.authenticated) {
      showAdmin();
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  loginMessage.textContent = 'Logging in...';

  try {
    await apiRequest('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({
        password: passwordInput.value
      })
    });

    passwordInput.value = '';
    loginMessage.textContent = '';
    showAdmin();

  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

async function loadMembers() {
  memberList.innerHTML = '<p>Loading team members...</p>';
  membersMessage.textContent = '';

  try {
    const data = await apiRequest('/api/admin/members');

    memberList.innerHTML = '';

    if (data.members.length === 0) {
      memberList.innerHTML = '<p>No team members added yet.</p>';
      return;
    }

    data.members.forEach(member => {
      const item = document.createElement('div');
      item.className = 'member-item';

      const details = document.createElement('div');

      const name = document.createElement('strong');
      name.textContent = member.name;

      const username = document.createElement('span');
      username.textContent = '@' + member.username;

      details.append(name, username);

      const removeButton = document.createElement('button');
      removeButton.className = 'remove-button';
      removeButton.textContent = 'Remove';

      removeButton.addEventListener('click', () => {
        removeMember(member.username, member.name);
      });

      item.append(details, removeButton);
      memberList.appendChild(item);
    });

  } catch (error) {
    memberList.innerHTML = '';
    membersMessage.textContent = error.message;
  }
}

addForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const name = document.getElementById('member-name').value.trim();
  const username = document.getElementById('member-username').value.trim();

  addMessage.textContent = 'Adding member...';

  try {
    await apiRequest('/api/admin/members', {
      method: 'POST',
      body: JSON.stringify({ name, username })
    });

    addForm.reset();
    addMessage.textContent = 'Member added successfully!';
    await loadMembers();

  } catch (error) {
    addMessage.textContent = error.message;
  }
});

async function removeMember(username, name) {
  const confirmed = confirm(`Are you sure you want to remove ${name}?`);

  if (!confirmed) return;

  membersMessage.textContent = 'Removing member...';

  try {
    await apiRequest(
      '/api/admin/members/' + encodeURIComponent(username),
      { method: 'DELETE' }
    );

    membersMessage.textContent = 'Member removed successfully!';
    await loadMembers();

  } catch (error) {
    membersMessage.textContent = error.message;
  }
}

document.getElementById('logout-button').addEventListener('click', async () => {
  try {
    await apiRequest('/api/admin/logout', {
      method: 'POST',
      body: JSON.stringify({})
    });

    showLogin();
    passwordInput.value = '';
    loginMessage.textContent = 'You have logged out.';

  } catch (error) {
    alert(error.message);
  }
});

checkSession();
