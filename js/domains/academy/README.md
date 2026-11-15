# Academy Domain (js/domains/academy)

## Overview
Staff training, menu knowledge, quiz testing, and XP gamification system. Tracks staff dish and cocktail mastery, administers multi-question interactive tests, and synchronizes learning performance bonuses into the tip distribution system.

## Interface
- `FOH.academyCatalogData.itemMatchesCluster`: Filters Academy items by Role Cluster (`CAPTAIN`, `WAITER`, `BARTENDER`, `HOSTESS`, `MANAGEMENT`) `[academy-catalog-data.js:itemMatchesCluster]`
- `FOH.academyQuiz.openQuizModal`: Launches the modal interactive quiz dialog for dishes or cocktails `[academy-quiz.js:openQuizModal]`
- `FOH.academyQuiz.buildQuizPool`: Compiles flashcard/quiz question sets for items `[academy-quiz.js:buildQuizPool]`
- `FOH.academyQuiz.completeQuizForEmployee`: Records quiz XP/mastery, syncs bonus tips, and posts `academy_quiz` event into `FOH.pointsMeritEngine` `[academy-quiz.js:completeQuizForEmployee]`
- `FOH.academyView.render`: Renders the main Academy dashboard view with isolated Cluster Level & category filters `[academy-view.js:render]`
- `FOH.academyView.setClusterFilter`: Switches manager cluster filter (`AUTO`, `ALL`, `CAPTAIN`, `WAITER`, `BARTENDER`, `HOSTESS`) `[academy-view.js:setClusterFilter]`
- `FOH.academyView.getItemsForCluster`: Returns Academy catalog items filtered for a specific Role Cluster `[academy-view.js:getItemsForCluster]`
- `FOH.academyView.resolveActiveCluster`: Resolves the logged-in employee Role Cluster or manager override filter `[academy-view.js:resolveActiveCluster]`

## Invariants
- Academy curriculum and Level progression (`1..5`) are isolated per Role Cluster without cross-role competition `[academy-view.js:renderAcademyView]`
- Perfect score (100%) is required to register an item as mastered (`masteredIds`) `[academy-quiz.js:completeQuizForEmployee]`
- Earned XP bonuses directly post `academy_quiz` events to the unified points ledger and recalculate tip eligibility points upon completion `[academy-quiz.js:completeQuizForEmployee]`

## Side Effects
- Mutates `foh-opening.academyProgress` in localStorage `[academy-quiz.js:renderQuizResultScreen]`
- Triggers modal dialog rendering (`HTMLDialogElement.showModal`) `[academy-quiz.js:openQuizModal]`

## Verification
- Run: `node --test tests/*.test.mjs`

