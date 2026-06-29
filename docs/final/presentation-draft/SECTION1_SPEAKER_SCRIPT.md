# Section 1 Speaker Script (Project Background, Motivation, Problem Statement)

## Scope
- Deck file: `EX1-Team3-Section1-Background-Motivation.pptx`
- Suggested duration: 2.0-2.5 minutes
- Language: English

## Slide 1 - Project Background and Context (about 45-55s)
"Good morning everyone. We are Team 3, and our product is Skill Tree Tracker Pro.

In our context, software engineering learning is not linear. Topics depend on each other, so prerequisite relationships matter. But most traditional LMS platforms still show content as flat chapter lists.

To solve this mismatch, we model course knowledge as a Directed Acyclic Graph, or DAG. In our current build, we already support teacher and student roles, official trees and personal forks, real-time shared editing, and AI-assisted assessment workflow.

So this is not only a feature demo. It is a full software engineering project with product scope, architecture decisions, and validation evidence." 

## Slide 2 - Motivation and Problem Statement (about 45-55s)
"Our motivation comes from one core gap: learning is dependency-driven, but many systems represent it as static and linear.

This creates three concrete pain points. First, prerequisite logic is hidden, so students do not know what to learn next or why they are blocked. Second, teachers often detect problems too late, usually after formal assessment failure. Third, if a system relies on only one AI provider, timeout or rate-limit failures can interrupt teaching flow.

Based on this, our user needs are clear. Students need visible progression states and personalized branches. Teachers need a live collaborative canvas with permission control and approval authority. The system also needs resilience under network and AI instability." 

## Slide 3 - System Goal and Value Proposition (about 45-60s)
"Our system goal is to connect curriculum structure, teaching actions, and student progression in one reliable workflow.

Goal A is to model knowledge correctly by enforcing DAG integrity on the server side. Goal B is to enable live teaching control through real-time synchronized collaboration. Goal C is to keep workflow resilient with provider-priority AI fallback between Claude and Gemini, plus manual fallback when needed.

From our latest validation baseline, backend unit and e2e tests are fully passing, collaboration stability checks are passing, and latency is within our performance target.

In the next section, we will show how these goals are implemented in our architecture and module interactions." 

## Delivery Tips
- Emphasize the phrase "visibility gap" on Slide 2.
- Slow down slightly when saying "Directed Acyclic Graph" and "server-side DAG integrity".
- Final transition sentence should invite the architecture speaker naturally.
