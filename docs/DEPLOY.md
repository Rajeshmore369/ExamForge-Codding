# Put ExamForge online

This guide puts ExamForge on DigitalOcean at `https://examforge.placio.org.in`. It is written for a Windows computer.

| Server | When it exists | Size | Price (December 2026, before tax) |
|---|---|---|---|
| `examforge-web`: website and API | Always | Basic, 2 vCPUs, 2 GB | $18 a month |
| `examforge-runner`: runs the students' code | Only during a coding exam | CPU-Optimized, 16 vCPUs, 32 GB | $0.50 an hour |

`placio-node-1` is not used, so the other Placio websites are not affected.

**Never type a password, key or connection string into a chat.** You paste them only into the black window in part 5.

## Part 1: Make a separate database for the live site

The live site needs its own empty database. If your laptop used the same one, starting ExamForge on the laptop would stop
the live site.

1. Open [console.neon.tech](https://console.neon.tech) and open your ExamForge project.
2. Look at the region of the project. Singapore is the best choice for a server in Bangalore. If it is in the USA or
   Europe, make a new project in Singapore and use that one.
3. Open **SQL Editor**, paste this line and press **Run**: `CREATE DATABASE examforge_live;`
4. Press **Connect**, choose the database `examforge_live`, and keep this page open. You copy the connection string in part 5.

## Part 2: Create the website server

1. In [DigitalOcean](https://cloud.digitalocean.com/droplets/new), choose region **Bangalore (BLR1)** and keep the default VPC network.
2. Image: **Ubuntu 24.04 (LTS) x64**.
3. Plan: **Basic** (shared CPU), **Regular**, the one with **2 GB / 2 CPUs, $18/mo**.
4. Backups: leave off. The data is in Neon, not on this server.
5. Authentication: **SSH Key**, and tick **examforge**.
6. Hostname: `examforge-web`. Press **Create Droplet**.
7. Copy its **ipv4** address. This guide calls it `WEB_IP`.

## Part 3: Point the domain to it

1. In [Cloudflare](https://dash.cloudflare.com), open `placio.org.in`, then **DNS**, then **Records**, then **Add record**.
2. Type **A**, name `examforge`, IPv4 address `WEB_IP`.
3. Proxy status: click the orange cloud so that it becomes grey, **DNS only**. This matters: the site gets its own HTTPS
   certificate, and it needs to see each visitor's real address.
4. Press **Save**. Do not change the other records.

## Part 4: Firewalls

In DigitalOcean, open **Networking**, then **Firewalls**, then **Create Firewall**. Make two. Leave the outbound rules as they are.

| | Firewall 1 | Firewall 2 |
|---|---|---|
| Name | `examforge-web` | `examforge-runner` |
| Inbound rules | SSH (TCP 22), HTTP (TCP 80), HTTPS (TCP 443), Custom UDP 443, each from all addresses | SSH (TCP 22) from all addresses; Custom TCP **4200** with the source **examforge-web** only (remove "All IPv4" and "All IPv6") |
| Apply to | the Droplet `examforge-web` | the tag `examforge-runner` (type it and create it) |

Firewall 2 then protects each new code server from its first second, because you give the server that tag.

## Part 5: Install

1. Open a **new** Command Prompt or PowerShell window. This command is the same in both. Put your own address in place of `WEB_IP`:

       ssh -i .ssh/examforge root@WEB_IP

   If it asks "Are you sure you want to continue connecting", type `yes`. You are now working on the server.
2. Paste this and press Enter. It takes a few minutes and ends with "This server is ready."

       git clone https://github.com/Rajeshmore369/ExamForge-Codding.git /opt/examforge && cd /opt/examforge && infra/production/setup-server.sh app

3. Paste this. It asks four questions: the website address (`examforge.placio.org.in`), the Neon connection string from
   part 1, your Resend API key, and the address that emails come from. The string and the key stay hidden while you paste.

       infra/production/configure.sh

4. Start the site. The first time takes about 5 to 10 minutes.

       cd /opt/examforge/infra/production/app && docker compose up -d --build --wait

5. Open `https://examforge.placio.org.in`. You should see the sign-in page with a padlock.

If something fails, copy the output of this command. It holds no passwords:

    cd /opt/examforge/infra/production/app && docker compose ps && docker compose logs --tail 30 api caddy

## Part 6: Create your account, then close registration

1. On the website, register your company with a long password.
2. Then stop strangers from making accounts on your site:

       cd /opt/examforge/infra/production/app && sed -i 's/^REGISTRATION=.*/REGISTRATION=closed/' .env && docker compose up -d

## Before each coding exam: create the code server

Do this at least 1 hour before the exam. A test with only multiple choice questions does not need it.

1. On the website server, show the token and copy the part after `RUNNER_TOKEN=`:

       grep RUNNER_TOKEN /opt/examforge/infra/production/app/.env

2. In DigitalOcean, create a Droplet: **Bangalore (BLR1)** with the same VPC network, **Ubuntu 24.04 (LTS) x64**,
   **CPU-Optimized**, **Regular**, **32 GB / 16 CPUs, $0.50/hour**, SSH key **examforge**. For a trial with a few people,
   **4 GB / 2 CPUs** is enough. If a size is not offered, ask DigitalOcean support to raise the limit of your account. This
   can take a day or more, so check it a week before.
3. Under **Additional Options**, tick **Startup scripts** and paste all of
   [create.sh](../infra/production/runner/create.sh). Replace `PASTE_YOUR_TOKEN_HERE` with the token.
4. Hostname `examforge-runner`, tag `examforge-runner`. Press **Create Droplet**.
5. Wait about 15 minutes: Java, C and C++ need large downloads. Open the new Droplet and copy its **Private IP**, which starts with `10.`
6. On the website server, connect it and test it. It must end with "The runner works and gVisor is on."

       /opt/examforge/infra/production/check-runner.sh PRIVATE_IP

   If it says `ECONNREFUSED`, the server is still installing. Try again after a few minutes.
7. Take a short test yourself: one right and one wrong answer, with **Run Code**.

## After the exam

1. Wait until every student is shown as completed. After a big exam, grading goes on for several minutes.
2. In DigitalOcean, open `examforge-runner`, then **Destroy**, then **Destroy this Droplet**. Switching it off is not
   enough: DigitalOcean charges until it is destroyed. No data is lost, because it holds none.

## Plans of Neon and Resend

- **Neon:** the free plan is enough for the trial. For an exam with hundreds of students, change to the **Launch** plan
  first. On the free plan the database stops when a limit is reached, and answers could then not be saved. Launch has no
  monthly minimum. Set its history window to 1 day, because Neon's history also holds deleted camera pictures.
- **Resend:** use a paid plan, such as Pro, for an exam with hundreds of students. Paid plans have no daily limit, but each
  has a number of emails a month, shown on Resend's Usage page. The free plan sends 100 emails a day. Each invitation is one
  email, and each finished exam sends one to the company address, so one test for 400 students needs about 800 emails.
  Invite everyone at once: the emails go out one after another, within Resend's limit of 10 requests a second, so 400 take a
  few minutes. An invitation that fails is marked **Not sent** on the Candidates page, with the reason, and **Send again**
  emails the same code. The Activity page lists every email. Do not update the site while emails are being sent: those that
  wait are then marked **Not sent**.

## Go-live checklist

Trial with 2 or 3 people:

- [ ] The invitation email arrives, and its link opens the live site
- [ ] Camera and microphone work, and a picture appears in the report
- [ ] Multiple choice is scored correctly, and a written answer can be given marks in the report
- [ ] **Run Code** passes a right answer and fails a wrong one, in each language you use
- [ ] Candidates know how long **Run Code** takes: Java, C and C++ are compiled first, which adds 2 to 3 seconds
- [ ] A solution near the time limit still passes. Programs that use a lot of memory run up to 4 times slower in gVisor
- [ ] An exam that runs out of time is submitted by itself and graded

Before real students:

- [ ] Registration is closed
- [ ] The exam uses questions you wrote yourself. This repository is public, so students can read the ready-made question
      bank and its answers on GitHub
- [ ] Neon is on the Launch plan, and Resend can send enough emails
- [ ] The code server passes `check-runner.sh` with the full size
- [ ] The text that students agree to before the camera opens is right for your exam. The report shows when each one agreed

Stop inviting students if exams do not start, answers are not saved, or `check-runner.sh` fails.

## Updating the site

Never during an exam: the site is away for a few seconds, and a new version could behave differently.

    cd /opt/examforge && git rev-parse --short HEAD && git pull && cd infra/production/app && docker compose up -d --build --wait

It first prints the old version. To go back, run this with that version in place of `OLD`:

    cd /opt/examforge && git checkout OLD && cd infra/production/app && docker compose up -d --build --wait

After going back, run `git checkout main` before the next update.

Do not go back to a version before `e9fbf7a` once a later one has run. The database then keeps reports in a new way, and the
older version cannot save finished exams in it.

## What was tested

On a 4-CPU test machine, with the images of this guide, a local PostgreSQL that answered after 40 ms, and made-up students:

- 400 students joined within 20 seconds, saved code every 2 seconds, sent heartbeats and camera pictures, and finished
  within 3 seconds: no errors. Half of the saves took under 0.6 seconds, and 95% under 1.2 seconds. Code execution was
  replaced by a stand-in in this test.
- The website and API containers used under 300 MB of memory and about half of one CPU.
- The code runner passed all its isolation tests in gVisor (release 20261223.0). It ran about 1.4 tests per second for
  each CPU. If 400 students leave 3 coding questions with 4 test cases each to the deadline, 16 CPUs need about 4 minutes.
  This is a calculation from 2 CPUs, not a test with 16.
- Java, C and C++ were measured the same way on 4 CPUs: 12 answers with 4 test cases each, all at once. An answer took
  5.2 CPU seconds in Java, 4.3 in C and C++, 3.6 in Python and 2.2 in JavaScript, compiling included. For 400 students who
  leave 3 coding questions to the deadline, 16 CPUs then need about 6.5 minutes in Java and 5.5 in C and C++. This is a
  calculation too. It delays the reports, not the students, and the size of the server can stay the same.

Not tested: DigitalOcean's servers and network, the real Neon and Resend under this load, and 400 real browsers.
