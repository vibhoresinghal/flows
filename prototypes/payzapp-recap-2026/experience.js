const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// This script's own release tag (experience.html: experience.js?v=…). Art this script
// adds itself carries it, so a phone holding an older theme.js in its cache can't pair
// new code with old pictures.
const APP_VERSION = (typeof document !== 'undefined' && document.currentScript && new URL(document.currentScript.src, location.href).searchParams.get('v')) || '';
const appVersioned = url => (APP_VERSION ? `${url}?v=${APP_VERSION}` : url);
const requestedScene = new URLSearchParams(window.location.search).get('scene');
const recapScene = ['intro', 'quiz', 'power', 'inactive', 'summary'].includes(requestedScene) ? requestedScene : 'intro';
if (reducedMotion) gsap.globalTimeline.timeScale(20);

// Emoji sprite sheet mapping
// Order: 🎯, 😎, 🌟, ✅, 🚀, 😅, 🙊, 🤏, ❌, 😬, 🎉
const EMOJI_SPRITE = {
    // Correct emojis (indices 0-4)
    CORRECT: {
        '🎯': 0, // Spot on!
        '😎': 1, // Nailed it!
        '🌟': 2, // You got it!
        '✅': 3, // Correct!
        '🚀': 4  // Awesome!
    },
    // Wrong emojis (indices 5-9)
    WRONG: {
        '😅': 5, // Not quite!
        '🙊': 6, // Oops!
        '🤏': 7, // Close one!
        '❌': 8, // Missed it!
        '😬': 9  // Almost!
    },
    // Outro emoji (index 10)
    OUTRO: {
        '🎉': 10
    }
};

// Helper function to get sprite position for an emoji
function getEmojiSpriteIndex(emoji) {
    // Check correct emojis
    if (EMOJI_SPRITE.CORRECT[emoji] !== undefined) {
        return EMOJI_SPRITE.CORRECT[emoji];
    }
    // Check wrong emojis
    if (EMOJI_SPRITE.WRONG[emoji] !== undefined) {
        return EMOJI_SPRITE.WRONG[emoji];
    }
    // Check outro emoji
    if (EMOJI_SPRITE.OUTRO[emoji] !== undefined) {
        return EMOJI_SPRITE.OUTRO[emoji];
    }
    return 0; // Default to first emoji
}

// Helper function to create emoji sprite element
// Note: The sprite image is 2x resolution (152px per emoji), displayed at 76px
function createEmojiSprite(emoji, size = '76px') {
    const spriteIndex = getEmojiSpriteIndex(emoji);
    // Parse the size to get numeric value
    const sizeValue = parseInt(size);
    // Background position is based on display size (after scaling)
    // Each emoji takes up 'sizeValue' pixels after the sprite is scaled
    const backgroundPosition = -(spriteIndex * sizeValue);

    const spriteEl = document.createElement('div');
    spriteEl.className = 'emoji-sprite';
    spriteEl.style.width = size;
    spriteEl.style.height = size;
    spriteEl.style.backgroundImage = 'url(assets/validation-emojis.png)';
    spriteEl.style.backgroundRepeat = 'no-repeat';
    spriteEl.style.backgroundPosition = `${backgroundPosition}px 0`;
    // Scale the 2x sprite to display size (auto height maintains aspect ratio)
    spriteEl.style.backgroundSize = `auto ${size}`;
    spriteEl.style.display = 'inline-block';

    return spriteEl;
}

// Audio elements for answer sounds
const correctSound = new Audio('assets/answer-correct.mp3');
const wrongSound = new Audio('assets/answer-wrong.mp3');

// Preload sounds
correctSound.load();
wrongSound.load();

// Play answer sound
function playAnswerSound(isCorrect) {
    if (document.hidden) return;
    if (RecapTheme.sound(isCorrect ? 'correct' : 'wrong')) return;
    try {
        const sound = isCorrect ? correctSound : wrongSound;
        sound.currentTime = 0; // Reset to start
        sound.play().catch(err => {
            // console.log('Could not play sound:', err);
        });
    } catch (e) {
        // console.log('Audio playback error:', e);
    }
}

// Debug toast function for testing API responses
// Set to true to show debug toasts, false to hide them
const SHOW_DEBUG_TOAST = false;

function showDebugToast(message, isSuccess = true) {
    if (!SHOW_DEBUG_TOAST) return;

    const toast = document.getElementById('debug-toast');

    if (toast) {
        toast.textContent = message;
        toast.style.backgroundColor = isSuccess ? '#16a34a' : '#dc2626';
        toast.style.color = 'white';

        // Show toast
        toast.style.opacity = '1';
        toast.style.transform = 'translateX(-50%) translateY(0)';

        // Hide after 3 seconds
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(-50%) translateY(1rem)';
        }, 3000);
    }
}

// Data - will be populated from API
let questions = [];

// Helper function to format currency
function formatCurrency(amount) {
    // Floor the amount to ignore any original decimal values
    const flooredAmount = Math.floor(amount);

    if (flooredAmount >= 10000000) {
        // Crores - show decimals only if division results in non-integer
        const crores = flooredAmount / 10000000;
        if (crores % 1 === 0) {
            // Whole number - no decimals
            return '₹' + crores.toLocaleString('en-IN') + ' Cr';
        } else {
            // Has decimals - show up to 2 decimal places, remove trailing zeros
            return '₹' + parseFloat(crores.toFixed(2)).toLocaleString('en-IN') + ' Cr';
        }
    } else if (flooredAmount >= 100000) {
        // Lakhs - show decimals only if division results in non-integer
        const lakhs = flooredAmount / 100000;
        if (lakhs % 1 === 0) {
            // Whole number - no decimals
            return '₹' + lakhs.toLocaleString('en-IN') + ' L';
        } else {
            // Has decimals - show up to 2 decimal places, remove trailing zeros
            return '₹' + parseFloat(lakhs.toFixed(2)).toLocaleString('en-IN') + ' L';
        }
    } else if (flooredAmount >= 1000) {
        return '₹' + flooredAmount.toLocaleString('en-IN');
    }
    return '₹' + flooredAmount;
}

// Helper function to get month name from date string
function getMonthName(dateString) {
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    const date = new Date(dateString);
    return months[date.getMonth()];
}

// Helper function to get first name (returns in Title Case)
function getFirstName(fullName) {
    const first = fullName.split(' ')[0];
    // Convert to title case (e.g., "ANOOP" -> "Anoop")
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

// Helper function to convert string to Title Case
function toTitleCase(str) {
    return str.toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
}

// Helper function to generate wrong option for numbers
// A plausible wrong answer above or below the right one. It never exceeds `max` (a higher
// guess that would goes below instead) and never equals the right answer.
function generateWrongOption(correctValue, isHigher = true, max = Infinity) {
    const higher = () => Math.round(correctValue * (1.5 + Math.random()));
    const lower = () => Math.round(correctValue * (0.3 + Math.random() * 0.4));
    let wrong = isHigher ? higher() : lower();
    if (wrong > max) wrong = lower();
    if (wrong === correctValue) wrong = correctValue + 1 <= max ? correctValue + 1 : correctValue - 1;
    return wrong;
}

// Helper function to generate wrong month
function generateWrongMonth(correctMonth) {
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    const correctIndex = months.indexOf(correctMonth);
    let wrongIndex;
    do {
        wrongIndex = Math.floor(Math.random() * 12);
    } while (wrongIndex === correctIndex);
    return months[wrongIndex];
}

// ========== USER SEGMENT LOGIC ==========

// Determine user segment based on total transaction value
function getUserSegment(totalSpends) {
    if (totalSpends < 1) return 'inactive';
    if (totalSpends <= 200000) return 'engaged';
    return 'power';
}

// Product names for Engaged segment (Card 1 trivia)
function getProductName(totalSpends) {
    if (totalSpends <= 20000) return 'a Marshall Emberton II Speaker';
    if (totalSpends <= 40000) return 'an Apple Watch SE';
    if (totalSpends <= 80000) return 'a PlayStation 5 Slim';
    if (totalSpends <= 150000) return 'an iPhone 16';
    return 'a Samsung S25 Ultra';
}

// Vehicle names for Power segment (Card 1 trivia)
function getVehicleName(totalSpends) {
    if (totalSpends <= 350000) return 'a Royal Enfield Super Meteor 650';
    if (totalSpends <= 500000) return 'an Aprilia RS 457';
    if (totalSpends <= 800000) return 'a Tata Tiago EV';
    if (totalSpends <= 1500000) return 'the new Mahindra Thar Roxx';
    if (totalSpends <= 2500000) return 'a Jeep Compass';
    if (totalSpends <= 4500000) return 'a BYD Seal EV';
    if (totalSpends <= 7500000) return 'a Toyota Fortuner Legender';
    if (totalSpends <= 12500000) return 'a Mercedes-Benz E-Class LWB';
    return 'a Land Rover Defender 110';
}

// Product image mapping for Engaged segment (Card 1 animation)
function getProductImage(totalSpends) {
    if (totalSpends <= 20000) return 'assets/product-speaker.png';
    if (totalSpends <= 40000) return 'assets/product-watch.png';
    if (totalSpends <= 80000) return 'assets/product-ps5.png';
    if (totalSpends <= 150000) return 'assets/product-iphone.png';
    return 'assets/product-samsung.png';
}

// Vehicle image mapping for Power segment (Card 1 animation)
function getVehicleImage(totalSpends) {
    if (totalSpends <= 350000) return 'assets/vehicle-enfield.png';
    if (totalSpends <= 500000) return 'assets/vehicle-aprilia.png';
    if (totalSpends <= 800000) return 'assets/vehicle-tiago.png';
    if (totalSpends <= 1500000) return 'assets/vehicle-thar.png';
    if (totalSpends <= 2500000) return 'assets/vehicle-compass.png';
    if (totalSpends <= 4500000) return 'assets/vehicle-byd.png';
    if (totalSpends <= 7500000) return 'assets/vehicle-fortuner.png';
    if (totalSpends <= 12500000) return 'assets/vehicle-mercedes.png';
    return 'assets/vehicle-defender.png';
}

// Get reveal image for Card 1 based on segment
function getCard1RevealImage(totalSpends, segment) {
    if (segment === 'inactive') return null; // No reveal for inactive users
    if (segment === 'engaged') return getProductImage(totalSpends);
    return getVehicleImage(totalSpends); // power segment
}

// Platform stats for inactive segment
const PLATFORM_STATS = {
    totalTransactions: 267784056,
    totalTransactionValue: 681155932796,
    highestStreak: 334,
    totalMerchantPayments: 10041105,
    totalCashback: 247113021,
    totalP2pPayments: 60889670,
    totalP2pValue: 226615436963,
    maxPotentialCashback: 2892 // Max yearly cashback potential
};

// ========== PAYMENT PERSONALITY LOGIC ==========

// Personality templates
const PERSONALITY_TEMPLATES = {
    1: {
        title: "Reward Master",
        message: "You've been turning points into perks like a pro on PayZapp"
    },
    2: {
        title: "Deal Hunter",
        message: "You've been quietly stacking up rewards all year on PayZapp"
    },
    3: {
        title: "Planner",
        message: "You've mastered the art of seamless payments with PayZapp"
    },
    4: {
        title: "Night Owl",
        message: "You're a late night spender who prefers to pay after sunset"
    },
    5: {
        title: "Early Bird",
        message: "Your payments happen as soon as the sun rises"
    },
    6: {
        title: "Digital Nomad",
        message: "From tiny taps to big spends, you've kept PayZapp busy & your life easy"
    }
};

// Personality filter thresholds
const PERSONALITY_FILTERS = {
    minimumNumberOfRcbpTransactions: 15,
    minimumNumberOfPayments: 200,
    minimumCashpointsEarned: 20,
    minimumCashpointsBurned: 20,
    minimumNumberOfPaymentsInEvening: 12,
    minimumNumberOfPaymentsInMorning: 12,
    eveningTimeThresholdIn24Hours: 18,
    morningTimeThresholdIn24Hours: 10
};

// Determine payment personality based on API data
function getPaymentPersonality(data) {
    // Check conditions in order of priority

    // Personality 1: The Reward Master
    if (data.cashbackSpends >= PERSONALITY_FILTERS.minimumCashpointsBurned) {
        return PERSONALITY_TEMPLATES[1];
    }

    // Personality 2: The Deal Hunter
    if (data.userTotalCashbackEarned >= PERSONALITY_FILTERS.minimumCashpointsEarned) {
        return PERSONALITY_TEMPLATES[2];
    }

    // Personality 3: The Planner
    if (data.rcbpTxns >= PERSONALITY_FILTERS.minimumNumberOfRcbpTransactions) {
        return PERSONALITY_TEMPLATES[3];
    }

    // Personality 6: The Digital Nomad (check before time-based ones)
    if (data.totalTxns >= PERSONALITY_FILTERS.minimumNumberOfPayments) {
        return PERSONALITY_TEMPLATES[6];
    }

    // Personality 4: The Night Owl
    if (data.maxHour >= PERSONALITY_FILTERS.eveningTimeThresholdIn24Hours &&
        data.txnCountMaxHourwise >= PERSONALITY_FILTERS.minimumNumberOfPaymentsInEvening) {
        return PERSONALITY_TEMPLATES[4];
    }

    // Personality 5: The Early Bird
    if (data.maxHour <= PERSONALITY_FILTERS.morningTimeThresholdIn24Hours &&
        data.txnCountMaxHourwise >= PERSONALITY_FILTERS.minimumNumberOfPaymentsInMorning) {
        return PERSONALITY_TEMPLATES[5];
    }

    // Default fallback: The Digital Nomad
    return PERSONALITY_TEMPLATES[6];
}

// Store user's personality globally for use in outro
let userPersonality = null;
let userFirstName = '';

// Store user data for Card 1 animation
let userTotalSpends = 0;
let userSegment = 'inactive';

// Calculate cashback percentage
// Capped at 100: a user can earn more than the advertised maximum (offers outside it).
function getCashbackPercentage(userCashback) {
    return Math.min(100, Math.round((userCashback / PLATFORM_STATS.maxPotentialCashback) * 100));
}

// Build questions from API data with segment-based content
function buildQuestionsFromData(data) {
    const firstName = getFirstName(data.userName);
    const correctMonth = getMonthName(data.maxMonth);
    const segment = getUserSegment(data.totalSpends);

    // Calculate chai cups (assuming ₹10 per cup)
    const chaiCups = Math.round(data.userTotalCashbackEarned / 10);
    const platformChaiCups = Math.round(PLATFORM_STATS.totalCashback / 10);
    const cashbackPercentage = getCashbackPercentage(data.userTotalCashbackEarned);

    // Helper function to check if value is valid (not null, undefined, or empty)
    const isValid = (value) => value !== null && value !== undefined && value !== '';

    // Array to collect valid questions
    const questions = [];
    let cardIndex = 0;

    // ========== CARD 1: Total Transaction Value ==========
    // Required fields: totalSpends (for engaged/power), or platform stats for inactive
    const card1Required = segment === 'inactive' || isValid(data.totalSpends);

    if (card1Required) {
        const card1 = {
            id: cardIndex++,
            illustration: "assets/illustration1.png",
            backgroundColor: recapColor("#0F4252", "assets/illustration1.png"),
            foreroundColor: recapColor("#D6F4FF", "assets/illustration1.png"),
            shareValue: segment === 'inactive' ? formatCurrency(PLATFORM_STATS.totalTransactionValue) : formatCurrency(data.totalSpends),
            shareLabel: segment === 'inactive' ? 'PAYZAPP TOTAL TRANSACTIONS' : `${firstName.toUpperCase()}'S TOTAL SPENDS`,
            shareMessage: segment === 'inactive'
                ? `PayZapp moved ${formatCurrency(PLATFORM_STATS.totalTransactionValue)} in 2026! Check it out 💸`
                : segment === 'engaged'
                    ? `${firstName} spent ${formatCurrency(data.totalSpends)} on PayZapp in 2026 — enough to buy ${getProductName(data.totalSpends)}!`
                    : `${firstName} spent ${formatCurrency(data.totalSpends)} on PayZapp in 2026 — enough to buy ${getVehicleName(data.totalSpends)}!`
        };

        if (segment === 'inactive') {
            card1.text = "Can you guess the total <span class='dm-serif-italic text-[1.45rem]'>money</span> moved on PayZapp this year?";
            card1.options = [formatCurrency(450000000000), formatCurrency(PLATFORM_STATS.totalTransactionValue)];
            card1.correctIndex = 1;
            card1.trivia = "PayZapp is safe, secure, and trusted by millions. Make your first payment today and join the club!";
            card1.shareTrivia = "PayZapp is safe, secure, and trusted by millions.";
            card1.shareProductImage = null;
        } else if (segment === 'engaged') {
            card1.text = "What's the total <span class='dm-serif-italic text-[1.45rem]'>cash</span> you moved on PayZapp?";
            card1.options = [formatCurrency(generateWrongOption(data.totalSpends, false)), formatCurrency(data.totalSpends)];
            card1.correctIndex = 1;
            card1.trivia = `We value every single rupee of your journey - thank you! Fun fact: That's enough to buy ${getProductName(data.totalSpends)}`;
            card1.triviaHighlight = getProductName(data.totalSpends).replace(/^(an?|the) /i, '');
            card1.summaryNote = `That's ${getProductName(data.totalSpends)}`;
            card1.shareTrivia = `That's enough to buy ${getProductName(data.totalSpends)}!`;
            card1.shareProductImage = getProductImage(data.totalSpends);
        } else {
            card1.text = "What's the total <span class='dm-serif-italic text-[1.45rem]'>cash</span> you moved on PayZapp?";
            card1.options = [formatCurrency(generateWrongOption(data.totalSpends, false)), formatCurrency(data.totalSpends)];
            card1.correctIndex = 1;
            card1.trivia = `Thanks for trusting us. That total is big enough to buy ${getVehicleName(data.totalSpends)}`;
            card1.triviaHighlight = getVehicleName(data.totalSpends).replace(/^(an?|the) /i, '');
            card1.summaryNote = `That's ${getVehicleName(data.totalSpends)}`;
            card1.shareTrivia = `That total could buy ${getVehicleName(data.totalSpends)}!`;
            card1.shareProductImage = getVehicleImage(data.totalSpends);
        }
        questions.push(card1);
    }

    // ========== CARD 2: Top Merchant ==========
    // Required fields: offusMerchantName (for engaged/power), or platform stats for inactive
    const card2Required = segment === 'inactive' || isValid(data.offusMerchantName);

    if (card2Required) {
        const merchantName = toTitleCase(data.offusMerchantName || '');
        const card2 = {
            id: cardIndex++,
            illustration: "assets/illustration2.png",
            shareIllustration: "assets/share-illustration2.png",
            backgroundColor: recapColor("#3F3313", "assets/illustration2.png"),
            foreroundColor: recapColor("#FFECB8", "assets/illustration2.png"),
            shareValue: segment === 'inactive' ? 'MobiKwik' : merchantName,
            shareLabel: segment === 'inactive' ? 'INDIA\'S TOP MERCHANT' : `${firstName.toUpperCase()}'S FAVOURITE MERCHANT`,
            shareMessage: segment === 'inactive'
                ? `MobiKwik was India's favourite merchant on PayZapp in 2026! 🛒`
                : `${firstName}'s top merchant on PayZapp in 2026 was ${merchantName}! 🛒`
        };

        if (segment === 'inactive') {
            card2.text = "Which <span class='dm-serif-italic text-[1.45rem]'>merchant</span> did India love the most on PayZapp?";
            card2.options = ['MobiKwik', 'Swiggy'];
            card2.correctIndex = 0;
            card2.trivia = "Experience 2X faster payments there with Zapp Account.";
            card2.triviaHighlight = "2X faster";
            card2.shareTrivia = "Experience 2X faster payments with Zapp Account.";
        } else {
            card2.text = "Your absolute favourite <span class='dm-serif-italic text-[1.45rem]'>merchant</span> in 2026 was...";
            card2.options = [merchantName, merchantName === 'Mobikwik' ? 'Swiggy' : 'Zomato'];
            card2.correctIndex = 0;
            card2.trivia = "Want to pay 2X faster next time? Upgrade to Zapp Account.";
            card2.triviaHighlight = "2X faster";
            card2.shareTrivia = `${firstName} loves shopping at ${merchantName}!`;
        }
        questions.push(card2);
    }

    // ========== CARD 3: Favourite Person ==========
    // Required fields: frqP2pPayee, frqP2pPayeeTxnCount (for engaged/power), or platform stats for inactive
    const card3Required = segment === 'inactive' || (isValid(data.frqP2pPayee) && isValid(data.frqP2pPayeeTxnCount));

    if (card3Required) {
        const card3 = {
            id: cardIndex++,
            illustration: "assets/illustration6.png",
            shareIllustration: "assets/share-illustration6.png",
            backgroundColor: recapColor("#0E3D4E", "assets/illustration6.png"),
            foreroundColor: recapColor("#D6F4FF", "assets/illustration6.png"),
            shareValue: segment === 'inactive' ? `${(PLATFORM_STATS.totalP2pPayments / 1000000).toFixed(0)}M` : toTitleCase(data.frqP2pPayee),
            shareLabel: segment === 'inactive' ? 'P2P PAYMENTS ON PAYZAPP' : `${firstName.toUpperCase()}'S FINANCIAL BESTIE`,
            shareMessage: segment === 'inactive'
                ? `${(PLATFORM_STATS.totalP2pPayments / 1000000).toFixed(0)} Million P2P payments on PayZapp in 2026!`
                : `${firstName}'s financial bestie on PayZapp is ${toTitleCase(data.frqP2pPayee)}!`
        };

        if (segment === 'inactive') {
            card3.text = "How many times did people send <span class='dm-serif-italic text-[1.45rem]'>love</span> (and money) to friends?";
            card3.options = [`${(PLATFORM_STATS.totalP2pPayments / 1000000).toFixed(0)}M times`, '25M times'];
            card3.correctIndex = 0;
            card3.trivia = "Sending money is great, but safety is key. Protect your money for just ₹5/month with Cyber Suraksha*.";
            card3.shareTrivia = "Sending money is great, but safety is key!";
        } else {
            // Funny Bollywood/TV character names for wrong option
            const funnyNames = [
                "Babu Bhaiya",
                "Geet",
                "Rocky Bhai",
                "Kattappa",
                "Sivagami",
                "Pushpa",
                "Bahubali",
                "Jethalal",
                "Anupama"
            ];
            const randomFunnyName = funnyNames[Math.floor(Math.random() * funnyNames.length)];

            card3.text = "Who is your financial <span class='dm-serif-italic text-[1.45rem]'>bestie</span> of 2026?";
            card3.options = [toTitleCase(data.frqP2pPayee), randomFunnyName];
            card3.correctIndex = 0;
            card3.trivia = `You paid ${toTitleCase(data.frqP2pPayee)} ${data.frqP2pPayeeTxnCount} times! Keep every transfer safe with Cyber Suraksha insurance for just ₹5/month*.`;
            card3.shareTrivia = `${firstName} paid ${toTitleCase(data.frqP2pPayee)} ${data.frqP2pPayeeTxnCount} times in 2026!`;
        }
        questions.push(card3);
    }

    // ========== CARD 4: Favourite Month ==========
    // Required fields: maxMonth (for all segments)
    const card4Required = isValid(data.maxMonth) && isValid(correctMonth);

    if (card4Required) {
        const card4 = {
            id: cardIndex++,
            illustration: "assets/illustration3.png",
            shareIllustration: "assets/share-illustration3.png",
            backgroundColor: recapColor("#373A27", "assets/illustration3.png"),
            foreroundColor: recapColor("#E9EECE", "assets/illustration3.png"),
            shareValue: correctMonth,
            shareLabel: segment === 'inactive' ? 'BIGGEST SPENDING MONTH' : `${firstName.toUpperCase()}'S PEAK MONTH`,
            shareMessage: segment === 'inactive'
                ? `${correctMonth} was the biggest spending month on PayZapp in 2026!`
                : `${firstName}'s peak spending month on PayZapp was ${correctMonth}!`
        };

        if (segment === 'inactive') {
            card4.text = "Which <span class='dm-serif-italic text-[1.45rem]'>month</span> saw the biggest spending spree on PayZapp?";
            card4.options = [correctMonth, generateWrongMonth(correctMonth)];
            card4.correctIndex = 0;
            card4.trivia = "Missed the sale? You can still save up to 16% on Groceries & Shopping via PayZapp Shop!";
            card4.shareTrivia = "Save up to 16% on Groceries & Shopping via PayZapp Shop!";
        } else {
            card4.text = "Which <span class='dm-serif-italic text-[1.45rem]'>month</span> turned you into a spending machine?";
            card4.options = [correctMonth, generateWrongMonth(correctMonth)];
            card4.correctIndex = 0;
            card4.trivia = "Planning a trip soon? You can save up to 33% on travel with PayZapp Shop.*";
            card4.shareTrivia = `${firstName} went all out in ${correctMonth}!`;
        }
        questions.push(card4);
    }

    // ========== CARD 5: Cashback Earned ==========
    // Required fields: userTotalCashbackEarned (for engaged/power), or platform stats for inactive
    // Skip if cashback is zero/missing OR if chai cups calculation results in 0
    const card5Required = segment === 'inactive' || (isValid(data.userTotalCashbackEarned) && data.userTotalCashbackEarned > 0 && chaiCups > 0);

    if (card5Required) {
        const card5 = {
            id: cardIndex++,
            illustration: "assets/illustration5.png",
            shareIllustration: "assets/share-illustration5.png",
            backgroundColor: recapColor("#3F2412", "assets/illustration5.png"),
            foreroundColor: recapColor("#FFE1DB", "assets/illustration5.png"),
            shareValue: segment === 'inactive' ? `${platformChaiCups.toLocaleString('en-IN')} Cups` : `${chaiCups} Cups`,
            shareLabel: segment === 'inactive' ? 'PAYZAPP CHAI FUND' : `${firstName.toUpperCase()}'S CHAI POTENTIAL`,
            shareMessage: segment === 'inactive'
                ? `PayZapp funded ${platformChaiCups.toLocaleString('en-IN')} cups of chai in 2026! ☕`
                : `${firstName}'s PayZapp cashback can buy ${chaiCups} cups of chai! ☕`
        };

        if (segment === 'inactive') {
            card5.text = "How many cups of <span class='dm-serif-italic text-[1.45rem]'>chai</span> did PayZapp fund this year?";
            card5.options = [`${(platformChaiCups / 1000000).toFixed(1)}M cups`, '5M cups'];
            card5.correctIndex = 0;
            card5.trivia = "Start paying your bills on PayZapp and you could earn up to ₹2,892/year!*";
            card5.shareTrivia = "PayZapp cashback funded millions of chai cups in 2026!";
        } else if (segment === 'engaged') {
            card5.text = "If your cashback was <span class='dm-serif-italic text-[1.45rem]'>chai</span>, how many cups would it be?";
            card5.options = [`${generateWrongOption(chaiCups, false)} cups`, `${chaiCups} cups`];
            card5.correctIndex = 1;
            card5.trivia = cashbackPercentage >= 100
                ? `You grabbed all the cashback PayZapp had to offer. You are a certified Cashback Conqueror!`
                : `You grabbed ${cashbackPercentage}% of the cashback PayZapp had to offer. Next year, let's aim for 100%!`;
            card5.shareTrivia = `${firstName}'s cashback equals ${chaiCups} cups of chai!`;
        } else {
            card5.text = "If your cashback was <span class='dm-serif-italic text-[1.45rem]'>chai</span>, how many cups would it be?";
            card5.options = [`${generateWrongOption(chaiCups, false)} cups`, `${chaiCups} cups`];
            card5.correctIndex = 1;
            card5.trivia = cashbackPercentage >= 100
                ? `Wow! That's all the cashback PayZapp had to offer. You are a certified Cashback Conqueror!`
                : `Wow! That's ${cashbackPercentage}% of all available cashback. You are a certified Cashback Conqueror!`;
            card5.shareTrivia = `${firstName} is a certified Cashback Conqueror with ${chaiCups} cups worth!`;
        }
        questions.push(card5);
    }

    // ========== CARD 6: Longest Streak ==========
    // Required fields: streakDays (for engaged/power), or platform stats for inactive
    const card6Required = segment === 'inactive' || isValid(data.streakDays);

    if (card6Required) {
        const card6 = {
            id: cardIndex++,
            illustration: "assets/illustration4.png",
            shareIllustration: "assets/share-illustration4.png",
            backgroundColor: recapColor("#36255B", "assets/illustration4.png"),
            foreroundColor: recapColor("#EED3F8", "assets/illustration4.png"),
            shareValue: segment === 'inactive' ? `${PLATFORM_STATS.highestStreak} Days` : `${data.streakDays} Day${data.streakDays > 1 ? 's' : ''}`,
            shareLabel: segment === 'inactive' ? 'LEGENDARY STREAK' : `${firstName.toUpperCase()}'S PAYMENT STREAK`,
            shareMessage: segment === 'inactive'
                ? `The legendary PayZapp streak was ${PLATFORM_STATS.highestStreak} days in 2026!`
                : `${firstName}'s longest PayZapp payment streak was ${data.streakDays} day${data.streakDays > 1 ? 's' : ''}!`
        };

        if (segment === 'inactive') {
            card6.text = "What was the legendary payment <span class='dm-serif-italic text-[1.45rem]'>streak</span> on PayZapp in 2026?";
            card6.options = [`${PLATFORM_STATS.highestStreak} days`, '150 days'];
            card6.correctIndex = 0;
            card6.trivia = "Start your streak today: Scan & Pay 10 times to grab a ₹50 Swiggy voucher!";
            card6.shareTrivia = `The legendary PayZapp streak was ${PLATFORM_STATS.highestStreak} days!`;
        } else {
            card6.text = "What was your longest payment <span class='dm-serif-italic text-[1.45rem]'>streak</span> in days?";
            card6.options = [`${data.streakDays} day${data.streakDays > 1 ? 's' : ''}`, `${generateWrongOption(data.streakDays, true, 365)} days`];
            card6.correctIndex = 0;
            card6.trivia = data.streakDays > PLATFORM_STATS.highestStreak
                ? `Legendary! You beat the platform record of ${PLATFORM_STATS.highestStreak} days. Can you keep it going in 2027?`
                : data.streakDays === PLATFORM_STATS.highestStreak
                    ? `Legendary! You matched the platform record of ${PLATFORM_STATS.highestStreak} days. Can you beat it in 2027?`
                    : `Impressive! The platform record is a massive ${PLATFORM_STATS.highestStreak}-day streak! Can you beat that in 2027?`;
            card6.shareTrivia = `${firstName} kept a ${data.streakDays}-day PayZapp streak going!`;
        }
        questions.push(card6);
    }

    // Log if any questions were skipped
    if (questions.length < 6) {
        // console.log(`[buildQuestionsFromData] Skipped ${6 - questions.length} question(s) due to missing data`);
    }

    return questions;
}

// Page colour changes between cards: a long, symmetrical ease so the hue drifts
// across rather than snapping. Overwrites any colour tween still in flight.
function tweenPageColor(color) {
    gsap.to(document.body, { backgroundColor: color, duration: 1.4, ease: 'sine.inOut', overwrite: 'auto' });
}

// ---------- Answers summary (themes with RecapTheme.summary, e.g. Pixel-fi) ----------
// The final spread becomes a bento of every correct answer: three tiles on the top
// page, three on the bottom page, split so the fold falls between rows.
const SUMMARY_TILES = {
    'assets/illustration1.png': { label: 'Cash moved', platform: 'Moved on PayZapp', icon: 'cash' },
    'assets/illustration2.png': { label: 'Top shop', platform: 'Top shop', icon: 'bag' },
    'assets/illustration6.png': { label: 'Bestie', platform: 'Love sent', icon: 'heart' },
    'assets/illustration3.png': { label: 'Big month', platform: 'Big month', icon: 'calendar' },
    'assets/illustration5.png': { label: 'Chai cups', platform: 'Chai cups', icon: 'cup' },
    'assets/illustration4.png': { label: 'Best streak', platform: 'Record streak', icon: 'bolt' }
};
// Full-colour 9x9 pixel icons shown in front of each answer. One character per
// pixel; '.' is empty and every other letter maps to a colour below.
const SUMMARY_PALETTE = {
    k: '#1B0F4A', w: '#FFFFFF', r: '#F0475B', o: '#FF9F3A', y: '#FFE45C',
    g: '#2FA35A', G: '#B8F5C8', p: '#FF5FA8', P: '#D63B86', v: '#6B44F2', V: '#4A2BD6',
    b: '#C47A3A', B: '#8A4E2E', s: '#DCD0FF'
};
const SUMMARY_ICONS = {
    cash: ['.........', 'kkkkkkkkk', 'kgggggggk', 'kgGGGGGgk', 'kgGgggGgk', 'kgGGGGGgk', 'kgggggggk', 'kkkkkkkkk', '.........'],
    bag: ['...kkk...', '..k...k..', '.kkkkkkk.', '.kvvvvvk.', '.kvsvvvk.', '.kvsvvvk.', '.kvvvvVk.', '.kVVVVVk.', '.kkkkkkk.'],
    heart: ['.kk...kk.', 'kppk.kppk', 'kpwpkpppk', 'kpwpppPpk', 'kpppppPPk', '.kppPPPk.', '..kpPPk..', '...kPk...', '....k....'],
    calendar: ['.k.....k.', 'kkkkkkkkk', 'krrrrrrrk', 'kwwwwwwwk', 'kwkwkwkwk', 'kwwwwwwwk', 'kwkwkwrwk', 'kwwwwwwwk', 'kkkkkkkkk'],
    cup: ['..w..w...', '.w..w....', '..w..w...', 'kkkkkkk..', 'kbbbbbkkk', 'kbobbbk.k', 'kbbbbBkkk', '.kbbBk...', '..kkk....'],
    bolt: ['....r....', '...rr....', '...ror...', '..roor.r.', '.rooyorr.', '.royyyor.', '.royyyyr.', '..ryyyr..', '...rrr...']
};

function summaryIcon(name) {
    const rows = SUMMARY_ICONS[name] || SUMMARY_ICONS.cash;
    const rects = rows.flatMap((row, y) => [...row].map((c, x) =>
        c === '.' ? '' : `<rect x="${x}" y="${y}" width="1" height="1" fill="${SUMMARY_PALETTE[c]}"/>`)).join('');
    return `<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

// Older webviews lack Element.replaceChildren.
function setChildren(el, ...nodes) {
    el.textContent = '';
    el.append(...nodes);
}

// Long names (a merchant, a payee, the user) must never spill out of a button, a tile
// or the share picture. Text is measured on a canvas, so it works on hidden and
// mid-flip pages too. clipText() shortens a string to a width, ending it with "…".
const measureCanvas = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
function textWidth(str, font, spacing = 0, ctx = measureCanvas) {
    ctx.font = font;
    return ctx.measureText(str).width + spacing * [...str].length;
}
function clipText(str, font, room, spacing = 0, ctx = measureCanvas) {
    if (textWidth(str, font, spacing, ctx) <= room) return str;
    const chars = [...str];
    while (chars.length > 1 && textWidth(`${chars.join('').trimEnd()}…`, font, spacing, ctx) > room) chars.pop();
    return `${chars.join('').trimEnd()}…`;
}
// Answer buttons keep their height whatever the answer's length, so the second button
// never slides off the page: a long answer gets smaller type on one line (down to 14px),
// then two tight lines at 13px, then "…".
function fitOptionButtons() {
    document.querySelectorAll('.option-btn:not([data-fit])').forEach(btn => {
        if (!btn.clientWidth) return; // not laid out yet; the next change tries again
        const full = btn.textContent;
        const style = getComputedStyle(btn);
        const base = parseFloat(style.fontSize);
        const room = btn.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 30; // 30: the tick shown once answered
        const font = size => `${style.fontWeight} ${size}px ${style.fontFamily}`;
        const spacing = size => (parseFloat(style.letterSpacing) || 0) / base * size;
        let size = base;
        while (size > 14 && textWidth(full, font(size), spacing(size)) > room) size -= 1;
        btn.dataset.fit = '1';
        if (textWidth(full, font(size), spacing(size)) <= room) {
            btn.style.whiteSpace = 'nowrap';
            if (size < base) btn.style.fontSize = `${size}px`;
            return;
        }
        const lineBox = parseFloat(style.lineHeight) || base * 1.25;
        const block = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + lineBox;
        btn.style.fontSize = '13px';
        btn.style.lineHeight = '15px';
        btn.style.paddingTop = btn.style.paddingBottom = `${Math.max(4, (block - 30) / 2)}px`;
        // Words wrap unevenly, so allow a little less than two full lines.
        const shown = clipText(full, font(13), room * 1.7, spacing(13));
        if (shown !== full) { btn.textContent = shown; btn.setAttribute('aria-label', full); }
    });
}

// Older webviews lack CSS :has(), so the states theme.css and style.css style are
// mirrored as classes: .answered (an option is marked correct), .has-summary (the
// answers summary is on the top page) and .has-outro (the last page's content).
function syncStateClasses() {
    const set = (el, name, on) => { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); };
    document.querySelectorAll('.options-container').forEach(el => set(el, 'answered', !!el.querySelector('.correct')));
    document.querySelectorAll('.illustration-placeholder').forEach(el => set(el, 'has-outro', !!el.querySelector('.outro-content')));
    const top = document.getElementById('top-content');
    if (top) set(top, 'has-summary', !!top.querySelector('.px-summary'));
    fitOptionButtons();
}
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.body) {
    new MutationObserver(syncStateClasses).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

function summaryTiles() {
    return questions.map(q => {
        const spec = SUMMARY_TILES[q.illustration] || { label: q.shareLabel || '', icon: 'cash' };
        return {
            label: userSegment === 'inactive' && spec.platform ? spec.platform : spec.label,
            value: q.options[q.correctIndex],
            note: q.summaryNote || '',
            icon: spec.icon
        };
    });
}

// Small pixel data pictures inside some tiles: a 12-month strip with the answer lit,
// a row of chai blocks (about 5 cups each), and one block per day of the streak (capped).
const SUMMARY_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function summaryViz(t) {
    if (t.icon === 'calendar') {
        const at = SUMMARY_MONTHS.indexOf(String(t.value).trim().slice(0, 3).toLowerCase());
        if (at < 0) return null;
        const strip = document.createElement('div');
        strip.className = 'px-viz px-viz-months';
        strip.setAttribute('aria-hidden', 'true');
        SUMMARY_MONTHS.forEach((m, i) => {
            const cell = document.createElement('i');
            if (i === at) cell.className = 'on';
            strip.appendChild(cell);
        });
        return strip;
    }
    if (t.icon === 'cup') {
        const cups = parseInt(String(t.value).replace(/[^\d]/g, ''), 10);
        if (!cups) return null;
        const strip = document.createElement('div');
        strip.className = 'px-viz px-viz-cups';
        strip.setAttribute('aria-hidden', 'true');
        // A single row of at most 12 blocks; each stands for 5 cups, or more on big years.
        const perBlock = Math.max(5, Math.ceil(cups / 12));
        const blocks = Math.max(1, Math.min(12, Math.round(cups / perBlock)));
        for (let i = 0; i < blocks; i++) {
            const cell = document.createElement('i');
            cell.style.background = i % 2 ? '#D2A27E' : '#B98560';
            strip.appendChild(cell);
        }
        return strip;
    }
    if (t.icon === 'bolt') {
        const days = parseInt(String(t.value).replace(/[^\d]/g, ''), 10);
        if (!days) return null;
        const grid = document.createElement('div');
        grid.className = 'px-viz px-viz-streak';
        grid.setAttribute('aria-hidden', 'true');
        const shown = Math.min(days, 42);
        for (let i = 0; i < shown; i++) {
            const cell = document.createElement('i');
            // Warm up along the streak: yellow, then orange, then red at the newest days.
            const f = i / Math.max(1, shown - 1);
            cell.style.background = f < 0.45 ? '#F2D27A' : f < 0.8 ? '#E9A066' : '#D9675E';
            grid.appendChild(cell);
        }
        return grid;
    }
    return null;
}

function summaryGrid(tiles, heroFirst, { animate = true } = {}) {
    const grid = document.createElement('div');
    grid.className = 'px-bento';
    tiles.forEach((t, i) => {
        const rest = heroFirst ? tiles.length - 1 : tiles.length;
        const wide = (heroFirst && i === 0) || (rest % 2 === 1 && i === tiles.length - 1);
        const tile = document.createElement('div');
        tile.className = `px-tile${wide ? ' px-tile--wide' : ''}${heroFirst && i === 0 ? ' px-tile--hero' : ''}`;
        tile.dataset.icon = t.icon;
        const head = document.createElement('div');
        head.className = 'px-tile-head';
        const label = document.createElement('span');
        label.className = 'px-tile-label';
        label.textContent = t.label;
        head.appendChild(label);
        const value = document.createElement('strong');
        value.className = 'px-tile-value';
        const icon = document.createElement('span');
        icon.className = 'px-tile-icon';
        icon.innerHTML = summaryIcon(t.icon);
        const text = document.createElement('span');
        text.className = 'px-tile-text';
        text.textContent = t.value;
        value.append(icon, text);
        tile.append(head, value);
        if (t.note) {
            const note = document.createElement('span');
            note.className = 'px-tile-note';
            note.textContent = t.note;
            tile.appendChild(note);
        }
        const viz = summaryViz(t);
        if (viz) tile.appendChild(viz);
        if (viz && viz.classList.contains('px-viz-streak')) tile.classList.add('px-tile--streak');
        grid.appendChild(tile);
    });
    const delay = heroFirst ? 0.35 : 0.5;
    if (animate && !reducedMotion) {
        gsap.from(grid.children, { opacity: 0, y: 12, duration: 0.32, stagger: 0.1, delay, ease: 'steps(4)' });
    }
    // Once laid out, shrink any value that would overflow its tile (long names), then
    // roll each value in: numbers count up in steps, words type in letter by letter.
    requestAnimationFrame(() => {
        grid.querySelectorAll('.px-tile-value').forEach((el, i) => {
            fitSummaryValue(el);
            if (animate && !reducedMotion) rollSummaryValue(el.querySelector('.px-tile-text'), delay + i * 0.1);
        });
        if (animate && !reducedMotion) {
            grid.querySelectorAll('.px-viz').forEach(viz => {
                const index = [...grid.children].indexOf(viz.closest('.px-tile'));
                gsap.from(viz.children, { opacity: 0, duration: 0.01, stagger: 0.035, delay: delay + index * 0.1 + 0.25 });
            });
        }
    });
    return grid;
}

function rollSummaryValue(el, delay) {
    if (!el) return;
    const final = el.textContent;
    const m = final.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (m) {
        const [, pre, num, post] = m;
        const decimals = (num.split('.')[1] || '').length;
        const grouped = num.includes(',');
        const target = parseFloat(num.replace(/,/g, ''));
        const fmt = v => grouped
            ? v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
            : v.toFixed(decimals);
        const counter = { v: 0 };
        el.textContent = pre + fmt(0) + post;
        gsap.to(counter, {
            v: target, duration: 0.9, delay, ease: 'steps(16)',
            onUpdate: () => { el.textContent = pre + fmt(counter.v) + post; },
            onComplete: () => { el.textContent = final; }
        });
    } else {
        const typed = { n: 0 };
        el.textContent = '';
        gsap.to(typed, {
            n: final.length, duration: Math.min(0.7, 0.06 * final.length), delay, ease: `steps(${final.length})`,
            onUpdate: () => { el.textContent = final.slice(0, Math.round(typed.n)); },
            onComplete: () => { el.textContent = final; }
        });
    }
}

function fitSummaryValue(el) {
    const tile = el.closest('.px-tile');
    const pad = getComputedStyle(tile);
    const room = tile.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (size > 15 && el.scrollWidth > room) {
        size -= 1;
        el.style.fontSize = `${size}px`;
    }
    // Still too long at the smallest size: shorten the words and end with "…".
    const text = el.querySelector('.px-tile-text');
    if (!text || el.scrollWidth <= room) return;
    const chars = [...text.textContent];
    while (chars.length > 1 && el.scrollWidth > room) {
        chars.pop();
        text.textContent = `${chars.join('').trimEnd()}…`;
    }
}

function fillSummaryTop(container) {
    RecapTheme.sound('finale');
    const kicker = document.createElement('p');
    kicker.className = 'px-summary-kicker';
    kicker.textContent = 'Every answer, all correct';
    const title = document.createElement('h2');
    title.className = 'px-summary-title';
    const pill = document.createElement('mark');
    pill.textContent = 'rewound';
    title.append('Your 2026, ', pill);
    container.className = 'outro-top-content px-summary px-summary--top';
    setChildren(container, kicker, title, summaryGrid(summaryTiles().slice(0, 3), true));
}

function fillSummaryBottom(outroTemplateClone) {
    const content = outroTemplateClone.querySelector('.outro-content');
    if (!content) return;
    content.classList.add('px-summary', 'px-summary--bottom');
    outroTemplateClone.classList.add('px-summary-wrap');
    const message = content.querySelector('.outro-message');
    const tiles = summaryTiles();
    const count = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][tiles.length] || String(tiles.length);
    if (message) message.textContent = `${count} answers, one great year. Show the squad.`;
    content.prepend(summaryGrid(tiles.slice(3, 6), false));
}

// Trivia is plain text; an optional `triviaHighlight` phrase gets its own span
// (the Pixel-fi theme draws it as a lavender pill, other themes leave it plain).
function setTriviaText(el, qData) {
    const text = qData.trivia || '';
    const phrase = qData.triviaHighlight;
    if (!phrase || !text.includes(phrase)) { el.innerText = text; return; }
    const at = text.indexOf(phrase);
    const span = document.createElement('span');
    span.className = 'trivia-hl';
    span.textContent = phrase;
    setChildren(el, text.slice(0, at), span, text.slice(at + phrase.length));
}

// Default fallback questions (used if API fails)
const defaultQuestions = [
    {
        id: 0,
        text: "What's the total <span class='dm-serif-italic text-[1.45rem]'>cash</span> that you moved on PayZapp?",
        options: ["₹50,898", "₹1,12,827"],
        correctIndex: 1,
        illustration: "assets/illustration1.png",
        trivia: "Try Zapp Account to move money 2x faster next year! ⚡",
        triviaHighlight: "2x faster",
        backgroundColor: recapColor("#0F4252", "assets/illustration1.png"),
        foreroundColor: recapColor("#D6F4FF", "assets/illustration1.png"),
        shareValue: "₹1,12,827",
        shareLabel: "YOUR TOTAL SPENDS",
        shareMessage: "One year. Countless transactions. Can you guess your 2026 highlights?"
    }
];

// Outro configuration
const outroData = {
    title: "The Digital Nomad",
    message: "From tiny taps to big spends, you've kept PayZapp busy & your life easy.",
    backgroundColor: recapColor("#2E2419"),
    shareMessage: "One year. Countless transactions. Can you guess your 2026 highlights?"
};

let currentQuestionIndex = 0;
let isFlipping = false;
// Tracks whether the user has already answered the current question
let hasAnsweredCurrentQuestion = false;
// Store user answers for each question: { selectedIndex, isCorrect }
let userAnswers = [];
// Track if card1 reveal animation (currency to product) has been triggered
let card1RevealTriggered = false;

// DOM Elements
const startBtn = document.getElementById('start-btn');
const introCover = document.querySelector('.intro-cover');
const validationOverlay = document.getElementById('validation-overlay');
const topContent = document.getElementById('top-content');
const introContentBelow = document.querySelector('.intro-content-below');
const notepad = document.querySelector('.notepad');
const stage = document.querySelector('.stage');
const bookFrame = document.querySelector('.book-frame');
const replayBtn = document.getElementById('replay-btn');

/* ---------- One scaling rule for every screen ----------
   The flipbook has one fixed design size and is never reflowed: 312 × 640 CSS px
   open, 312 × 320 closed (the cover). Every device gets that same layout,
   scaled as a whole by --notepad-scale, so the question, answers and art always
   sit exactly as designed. Reference: a 390 × 844 phone shows the book at 1×.

   scale = clamp(min(widthScale, heightScale), 0.45, 1.15)
     widthScale  = viewport width / 390   (the book keeps 80% of the screen width)
     open book   heightScale = (height − top bar 72 − bottom room) / (640 + 16 stacked pages)
                 bottom room = 66 for the "Swipe up for next" hint and its rise (every phone)
     closed book heightScale = (height − top padding − 32 gap − cover copy − bottom padding) / 320
   Safe-area insets (notches, gesture bars, app webviews) are added to the top
   and bottom room. Recomputed on every resize and orientation change; the CSS in
   experience.css reads --fit-open / --fit-closed and uses the same numbers. */
const BOOK = { open: 640, closed: 320, pages: 16, refWidth: 390, topBar: 72, min: 0.45, max: 1.15 };
const safeArea = (() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(probe);
    return () => { const cs = getComputedStyle(probe); return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 }; };
})();
let coverCopyHeight = 0;
function measureCoverCopy() {
    if (!introContentBelow || getComputedStyle(introContentBelow).display === 'none') return coverCopyHeight;
    const cs = getComputedStyle(introContentBelow);
    const kids = [...introContentBelow.children].filter(el => getComputedStyle(el).display !== 'none' && el.offsetHeight);
    const gap = parseFloat(cs.rowGap) || 0;
    const h = kids.reduce((sum, el) => {
        const k = getComputedStyle(el);
        return sum + el.offsetHeight + (parseFloat(k.marginTop) || 0) * (k.marginTop === 'auto' ? 0 : 1) + (parseFloat(k.marginBottom) || 0);
    }, 0) + gap * Math.max(0, kids.length - 1) + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    if (h) coverCopyHeight = h;
    return coverCopyHeight;
}
function fitBook() {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const safe = safeArea();
    const clamp = s => Math.min(BOOK.max, Math.max(BOOK.min, s));
    const widthScale = vw / BOOK.refWidth;
    const bottomRoom = 66 + safe.bottom; // the "Swipe up for next" hint shows on every phone
    const openScale = clamp(Math.min(widthScale, (vh - BOOK.topBar - safe.top - bottomRoom) / (BOOK.open + BOOK.pages)));
    const coverTop = vh <= 620 ? 76 : Math.min(140, Math.max(88, vh * 0.14));
    const coverBottom = Math.max(24, safe.bottom);
    const closedScale = clamp(Math.min(widthScale, (vh - coverTop - 32 - measureCoverCopy() - coverBottom) / BOOK.closed));
    const root = document.documentElement.style;
    root.setProperty('--fit-open', openScale.toFixed(4));
    root.setProperty('--fit-closed', closedScale.toFixed(4));
}
/* iOS Safari ignores backface-visibility on cover parts that are composited on
   their own (the animated lockup, the rings layer, drop-shadows), so they show
   mirrored through the back while the cover flips open. Hide the front face
   ourselves once the cover has turned past 90°; returning to the intro shows it again. */
const coverFront = document.querySelector('.intro-cover > .cover-content');
function hideCoverFrontWhenTurned() {
    if (!coverFront) return;
    const turned = Math.abs(Number(gsap.getProperty(introCover, 'rotationX')) || 0) > 90;
    coverFront.style.visibility = turned ? 'hidden' : '';
}
fitBook();
document.fonts?.ready.then(fitBook);
window.addEventListener('resize', fitBook);
window.addEventListener('orientationchange', () => setTimeout(fitBook, 250));

// We have two physical cards in the DOM to create the infinite loop effect
const card1 = document.getElementById('card-1');
const card2 = document.getElementById('card-2');

// Audio for page flip sound effect
const pageFlipAudio = new Audio('assets/page-flip.m4a');
// Theme sound first (Pixel-fi: an 8-bit blip), else the original page-flip audio.
function playFlipSound() {
    if (document.hidden || RecapTheme.sound('flip')) return;
    pageFlipAudio.play().catch(() => { });
}
pageFlipAudio.preload = 'auto';
pageFlipAudio.volume = 0.7; // Set volume to 70%

let activeCard = card1;
let nextCard = card2;

let openingTimeline = null;
let introEntranceTimeline = null;
let introResetTimer = null;
let isReturningToIntro = false;
let peepTimeline;
let bottomHalfNudgeTimeline;

// ========== AUTO-FLIP TIMER ==========
let autoFlipTimer = null;
// The page turns by itself 3.5 s after the fun fact starts appearing (it used to
// wait for the fun fact to finish typing, then count 5 s). A tap or drag turns it sooner.
const AUTO_FLIP_DELAY = 3500;

function startAutoFlipTimer() {
    if (document.hidden || reducedMotion) return;
    // Don't auto-flip on outro state (after all questions answered)
    const inOutroState = currentQuestionIndex >= questions.length;
    if (inOutroState) return;

    // Clear any existing timer
    stopAutoFlipTimer();

    // Show and animate the progress bar
    const progressContainer = document.getElementById('autoflip-progress');
    const progressBar = progressContainer?.querySelector('.autoflip-progress-bar');

    if (progressContainer && progressBar) {
        // Reset progress bar
        progressBar.classList.remove('animating');
        progressBar.style.width = '0%';

        // Show progress container
        gsap.to(progressContainer, { opacity: 1, duration: 0.2 });

        // Start animation after a tiny delay to ensure reset
        progressBar.style.animationDuration = `${AUTO_FLIP_DELAY}ms`;
        setTimeout(() => {
            progressBar.classList.add('animating');
        }, 50);
    }

    // Set timer to auto-flip
    autoFlipTimer = setTimeout(() => {
        // Trigger the flip
        if (!isFlipping && hasAnsweredCurrentQuestion) {
            flipPage();
        }
    }, AUTO_FLIP_DELAY);
}

function stopAutoFlipTimer() {
    // Clear the timer
    if (autoFlipTimer) {
        clearTimeout(autoFlipTimer);
        autoFlipTimer = null;
    }

    // Hide and reset the progress bar
    const progressContainer = document.getElementById('autoflip-progress');
    const progressBar = progressContainer?.querySelector('.autoflip-progress-bar');

    if (progressContainer && progressBar) {
        progressBar.classList.remove('animating');
        progressBar.style.width = '0%';
        gsap.to(progressContainer, { opacity: 0, duration: 0.2 });
    }
}

// Utility function to add click scale animation to elements
function addClickScaleAnimation(element) {
    if (!element) return;

    const handleClick = (e) => {
        // Create a quick scale down animation
        gsap.to(element, {
            scale: 0.95,
            duration: 0.1,
            ease: "power2.out",
            onComplete: () => {
                // Scale back up
                gsap.to(element, {
                    scale: 1,
                    duration: 0.15,
                    ease: "power2.out"
                });
            }
        });
    };

    element.addEventListener('mousedown', handleClick);
    element.addEventListener('touchstart', handleClick, { passive: true });
}

// Asset Preloader - All image assets
const ASSETS_TO_PRELOAD = [
    // Core UI assets
    RecapTheme.asset('lockup.svg'),
    RecapTheme.asset('wordmark.svg'),
    'assets/pz-logo.svg',
    'assets/flipbook-rings.svg',
    RecapTheme.asset('preview.svg'),
    RecapTheme.asset('cover.svg'),
    RecapTheme.asset('backdrop.svg'),
    'assets/hdfc.png',

    // Illustrations
    'assets/illustration1.png',
    'assets/illustration2.png',
    'assets/illustration3.png',
    'assets/illustration4.png',
    'assets/illustration5.png',
    'assets/illustration6.png',

    // Share Illustrations
    'assets/share-illustration1.png',
    'assets/share-illustration2.png',
    'assets/share-illustration3.png',
    'assets/share-illustration4.png',
    'assets/share-illustration5.png',
    'assets/share-illustration6.png',
    'assets/share-illustration-final.png',

    // Outro
    'assets/outro-top.png',
    'assets/outro-bottom.png',

    // Validation
    'assets/validation-emojis.png',

    // Card 1 overlays
    'assets/currency-note.png',
    'assets/product-iphone.png',
    'assets/product-ps5.png',
    'assets/product-samsung.png',
    'assets/product-speaker.png',
    'assets/product-watch.png',
    'assets/vehicle-aprilia.png',
    'assets/vehicle-byd.png',
    'assets/vehicle-compass.png',
    'assets/vehicle-defender.png',
    'assets/vehicle-enfield.png',
    'assets/vehicle-fortuner.png',
    'assets/vehicle-mercedes.png',
    'assets/vehicle-thar.png',
    'assets/vehicle-tiago.png',

    // Card 2 overlays
    'assets/smartphone.png',
    'assets/bubble1.png',
    'assets/bubble2.png',
    'assets/bubble3.png',
    'assets/bubble4.png',

    // Card 3 overlays
    'assets/handshake.png',
    'assets/heart.png',

    // Card 4 overlays
    'assets/calendar.png',
    'assets/calendar-tick.png',

    // Card 5 overlays
    'assets/chai.png',
    'assets/steam.png',

    // Feature cards
    'assets/feature-1.png',
    'assets/feature-2.png',
    'assets/feature-3.png',
    'assets/feature-4.png',
    'assets/feature-5.png',
    'assets/feature-6.png',

    // Icons & backgrounds
    'assets/rays-bg.svg',
    'assets/rays-bg-yellow.svg',
    'assets/security.svg',
    'assets/shopping.svg',
    'assets/speed.svg',
    'assets/users.svg'
];

// Keep the first visible surfaces decoded while the opening is prepared.
const preparedOpeningImages = [];
const OPENING_ASSETS = new Set([
    RecapTheme.asset('cover.svg'), 'assets/illustration1.png', 'assets/currency-note.png',
    'assets/illustration2.png', 'assets/smartphone.png', RecapTheme.asset('lockup.svg'),
    'assets/flipbook-rings.svg', 'assets/pz-logo.svg', RecapTheme.asset('wordmark.svg')
]);

function preloadAssets() {
    return new Promise((resolve) => {
        let loadedCount = 0;
        const totalAssets = ASSETS_TO_PRELOAD.length;

        // If no assets, resolve immediately
        if (totalAssets === 0) {
            resolve();
            return;
        }

        ASSETS_TO_PRELOAD.forEach((src) => {
            const img = new Image();
            const finish = () => {
                loadedCount++;
                if (loadedCount >= totalAssets) {
                    resolve();
                }
            };
            img.onerror = finish;
            img.onload = async () => {
                if (OPENING_ASSETS.has(src)) {
                    try { await img.decode(); } catch { /* A loaded image remains usable. */ }
                    preparedOpeningImages.push(img);
                }
                finish();
            };
            img.src = src;
        });

        // Fallback timeout - don't wait more than 10 seconds
        setTimeout(() => {
            resolve();
        }, 10000);
    });
}

function hidePreloader() {
    // Stop the rotating messages
    stopLoaderMessages();

    const preloader = document.getElementById('preloader');
    if (preloader) {
        // Use GSAP for smooth, graceful fadeout
        gsap.to(preloader, {
            opacity: 0,
            duration: 0.4,
            ease: "power2.inOut",
            onComplete: () => {
                preloader.style.display = 'none'; // Hide instead of remove for retry
            }
        });
    }
}

// Show preloader (for retry)
function showPreloader() {
    const preloader = document.getElementById('preloader');
    if (preloader) {
        // Kill any existing animations on preloader
        gsap.killTweensOf(preloader);

        // Reset state - make visible but transparent first
        preloader.style.display = 'flex';
        preloader.style.opacity = '0';

        // Now animate opacity to 1
        gsap.to(preloader, {
            opacity: 1,
            duration: 0.3,
            ease: "power2.out"
        });

        startLoaderMessages();
    }
}

// Rotating loader messages
const LOADER_MESSAGES = [
    "Polishing your trophy...",
    "Unwrapping your 2026 story...",
    "Brewing your year in review...",
    "Zapping the numbers together..."
];
let loaderMessageIndex = 0;
let loaderMessageInterval = null;

function startLoaderMessages() {
    const messageEl = document.getElementById('loader-message');
    if (!messageEl) return;

    // Set initial opacity explicitly for GSAP to animate
    messageEl.style.opacity = '0.6';

    loaderMessageInterval = setInterval(() => {
        // Fade out
        gsap.to(messageEl, {
            opacity: 0,
            duration: 0.2,
            ease: "power2.out",
            onComplete: () => {
                // Change message
                loaderMessageIndex = (loaderMessageIndex + 1) % LOADER_MESSAGES.length;
                messageEl.textContent = LOADER_MESSAGES[loaderMessageIndex];
                // Fade in
                gsap.to(messageEl, {
                    opacity: 0.6,
                    duration: 0.2,
                    ease: "power2.in"
                });
            }
        });
    }, 1200); // 800ms visible + 200ms fade out + 200ms fade in
}

function stopLoaderMessages() {
    if (loaderMessageInterval) {
        clearInterval(loaderMessageInterval);
        loaderMessageInterval = null;
    }
}

// Error screen functions
function showErrorScreen() {
    const errorScreen = document.getElementById('error-screen');
    if (errorScreen) {
        // Kill any existing animations
        gsap.killTweensOf(errorScreen);

        // Remove hidden class and reset opacity
        errorScreen.classList.remove('hidden');
        errorScreen.style.opacity = '0';

        // Fade in
        gsap.to(errorScreen, {
            opacity: 1,
            duration: 0.3,
            ease: "power2.out"
        });
    }
}

function hideErrorScreen() {
    const errorScreen = document.getElementById('error-screen');
    if (errorScreen) {
        // Kill any existing animations
        gsap.killTweensOf(errorScreen);

        // Fade out
        gsap.to(errorScreen, {
            opacity: 0,
            duration: 0.3,
            ease: "power2.in",
            onComplete: () => {
                errorScreen.classList.add('hidden');
            }
        });
    }
}

// Retry function for API failure
async function retryFetchData() {
    const retryBtn = document.getElementById('retry-api-btn');
    const stage = document.querySelector('.stage');

    if (retryBtn) {
        retryBtn.disabled = true;
        retryBtn.innerHTML = 'Retrying...';
    }

    // Hide the stage (intro content) before fading out error screen
    if (stage) {
        gsap.set(stage, { opacity: 0 });
    }

    // Fade out error screen
    hideErrorScreen();

    // Wait for error screen to fade out
    await new Promise(resolve => setTimeout(resolve, 300));

    // Show preloader
    showPreloader();

    // Track when preloader appeared
    const preloaderStartTime = Date.now();
    const MIN_PRELOADER_DURATION = 1500; // Minimum 1.5 seconds

    // Try init again
    try {
        await init();

        // Ensure preloader is visible for minimum duration
        const elapsedTime = Date.now() - preloaderStartTime;
        const remainingTime = Math.max(0, MIN_PRELOADER_DURATION - elapsedTime);
        await new Promise(resolve => setTimeout(resolve, remainingTime));

        // Fade out preloader
        hidePreloader();

        // Wait for preloader to fade out
        await new Promise(resolve => setTimeout(resolve, 500));

        // Now fade in the stage/intro content
        if (stage) {
            gsap.to(stage, { opacity: 1, duration: 0.5, ease: "power2.out" });
        }

        initSnowfall();
        animateIntroElements();
        if (recapScene !== 'intro') mountRecapScene(recapScene);
    } catch (error) {
        console.error('Retry failed:', error);

        // Ensure preloader is visible for minimum duration even on error
        const elapsedTime = Date.now() - preloaderStartTime;
        const remainingTime = Math.max(0, MIN_PRELOADER_DURATION - elapsedTime);
        await new Promise(resolve => setTimeout(resolve, remainingTime));

        hidePreloader();
        // Error screen is already shown by init()

        // Reset retry button
        if (retryBtn) {
            retryBtn.disabled = false;
            retryBtn.innerHTML = 'Try Again';
        }
    }
}

// Subtle entry animations for intro elements
/* Pixel-fi cover: the lockup is put in the page as live SVG (instead of an image) so
   its pieces can arrive one by one: tile, RECAP, 2026, orbit, sparkles. The groups
   are tagged in build-pixel-art.py lockup_body(). If it cannot be loaded the image
   stays and nothing animates. */
const coverLockupReady = (async () => {
    if (document.documentElement.dataset.theme !== 'pixel') return null;
    const img = document.querySelector('.cover-content .logo-area img');
    if (!img) return null;
    try {
        const text = await (await fetch(RecapTheme.asset('lockup.svg'))).text();
        const parsed = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        if (parsed.nodeName !== 'svg' || !parsed.querySelector('.lk-recap')) return null;
        const svg = document.importNode(parsed, true);
        svg.removeAttribute('width');
        svg.removeAttribute('height');
        svg.classList.add('cover-lockup');
        img.replaceWith(svg);
        return svg;
    } catch (error) {
        return null;
    }
})();

let lockupIntroTimeline = null;
function playLockupIntro(svg) {
    lockupIntroTimeline?.kill();
    const q = selector => svg.querySelectorAll(selector);
    const own = (i, el) => el.getAttribute('opacity') || 1;
    gsap.set(q('.lk-tile, .lk-recap, .lk-year, .lk-spark'), { transformOrigin: '50% 50%' });
    lockupIntroTimeline = gsap.timeline({ delay: 0.35 })
        // The app tile drops in and bounces to rest.
        .fromTo(q('.lk-tile'), { y: -46, scale: 0.6, opacity: 0 },
            { y: 0, scale: 1, opacity: 1, duration: 0.6, ease: 'bounce.out' })
        // RECAP slams down from close up; the whole lockup takes the knock.
        .fromTo(q('.lk-recap'), { scale: 1.9, opacity: 0 },
            { scale: 1, opacity: 1, duration: 0.26, ease: 'power3.in' }, 0.3)
        .fromTo(svg, { y: 0 }, { y: 3, duration: 0.05, ease: 'none', yoyo: true, repeat: 3 }, 0.56)
        // 2026 pops up underneath.
        .fromTo(q('.lk-year'), { y: 26, scale: 0.3, opacity: 0 },
            { y: 0, scale: 1, opacity: 1, duration: 0.38, ease: 'back.out(2.2)' }, 0.62)
        // The orbit is drawn round the type, dot by dot.
        .fromTo(q('.lk-orbit-back rect'), { opacity: 0 },
            { opacity: own, duration: 0.01, stagger: { amount: 0.45 } }, 0.9)
        .fromTo(q('.lk-orbit-front rect'), { opacity: 0 },
            { opacity: own, duration: 0.01, stagger: { amount: 0.17 } }, 0.93)
        // Sparkles pop, then keep twinkling.
        .fromTo(q('.lk-spark'), { scale: 0, rotation: -90, opacity: 1 },
            { scale: 1, rotation: 0, duration: 0.3, ease: 'back.out(4)', stagger: 0.09 }, 1.05)
        .to(q('.lk-spark'), { scale: 0.55, opacity: 0.6, duration: 0.45, ease: 'steps(2)',
            yoyo: true, repeat: -1, repeatDelay: 1.3, stagger: 0.5 }, 1.9);
}

function animateIntroElements() {
    // Set initial states - subtle starting positions
    gsap.set('.notepad-anim', { opacity: 0, y: 15 });
    gsap.set('.intro-below-anim', { opacity: 0, y: 20 });

    // Create timeline for gentle animations
    introEntranceTimeline?.kill();
    const tl = introEntranceTimeline = gsap.timeline({ delay: 0.1 });
    coverLockupReady.then(svg => { if (svg) playLockupIntro(svg); });

    // Animate notepad/flipbook as one unit - gentle fade and rise
    tl.to('.notepad-anim', {
        opacity: 1,
        y: 0,
        duration: 0.8,
        ease: "power1.out"
    })
        // Animate bottom content with gentle stagger
        .to('.intro-below-anim', {
            opacity: 1,
            y: 0,
            duration: 0.6,
            ease: "power1.out",
            stagger: 0.12
        }, "-=0.5");

    return tl;
}

// Initialize
async function init() {
    // Isolated sample profile: this public prototype never reads an app or bank bridge.
    try {
        const data = window.RECAP_DEMO.profileForScene(recapScene);
        // Build questions from API data
        questions = buildQuestionsFromData(data);
        // Store user data for Card 1 animation
        userTotalSpends = data.totalSpends || 0;
        userSegment = getUserSegment(userTotalSpends);
        // Calculate and store user's payment personality
        userPersonality = getPaymentPersonality(data);
        // Store and update user's first name
        userFirstName = data.userName ? getFirstName(data.userName) : '';
        const userFirstNameEl = document.getElementById('user-first-name');
        if (userFirstNameEl && userFirstName) {
            userFirstNameEl.textContent = userFirstName;
        }
    } catch (error) {
        console.error('Error fetching remote data:', error);

        // Show error screen when API fails (only skip if mock data is enabled)
        showDebugToast('✗ Failed to fetch data', false);
        showErrorScreen();
        throw error; // Re-throw to prevent further initialization
    }

    // Initialize validation overlay with default emoji sprite
    if (validationOverlay) {
        const targetIcon = validationOverlay.querySelector('.target-icon');
        if (targetIcon) {
            targetIcon.innerHTML = ''; // Clear any existing content
            targetIcon.appendChild(createEmojiSprite('🎯', '76px')); // Default to first correct emoji
        }
    }

    // Don't render Q1 on Top Static yet - wait for intro to finish
    // renderTopContent(questions[0]); // REMOVED

    // Prepare the first illustration while hidden, before any cover movement.
    renderCard(activeCard, 0);

    // 4. Render Q2 Illus on Card 2 Front (Underneath)
    // 5. Render Q3 Question on Card 2 Back
    if (questions.length > 1) {
        renderCard(nextCard, 1);
    }

    // Start the peep-in animation loop
    startPeepAnimation();

    // Add click scale animation to start button
    if (startBtn) {
        addClickScaleAnimation(startBtn);
    }

    // Add click scale animation to nav buttons
    const navButtons = document.querySelectorAll('.nav-icon');
    navButtons.forEach(btn => addClickScaleAnimation(btn));

    // Add click handler for replay button
    if (replayBtn) {
        replayBtn.addEventListener('click', () => {
            returnToIntro();
        });
    }

    // Function to start the quiz (extracted for reuse)
    function startQuiz() {
        if (!introCover || introCover.style.display === 'none' || openingTimeline || isReturningToIntro) return;
        RecapTheme.sound('start');
        isFlipping = true;
        startBtn.disabled = true;
        currentQuestionIndex = 0;
        hasAnsweredCurrentQuestion = false;
        userAnswers = [];
        card1RevealTriggered = false;
        hideSnowfall();

        // Stop the entrance/peep at their current pose, including an early tap.
        introEntranceTimeline?.kill();
        peepTimeline?.kill();
        gsap.killTweensOf([notepad, introCover]);
        const oldTop = bookFrame.offsetTop;
        const oldScale = parseFloat(getComputedStyle(bookFrame).scale) || 1;
        const oldY = Number(gsap.getProperty(notepad, 'y')) || 0;
        const oldX = Number(gsap.getProperty(notepad, 'x')) || 0;

        // Freeze the copy at its visible position while it fades, so switching
        // to the quiz layout cannot send it back to the original fixed footer.
        const copyRect = introContentBelow.getBoundingClientRect();
        gsap.set(introContentBelow, {
            position: 'fixed', top: copyRect.top, left: copyRect.left,
            width: copyRect.width, height: copyRect.height, margin: 0,
            transform: 'none', pointerEvents: 'none'
        });
        renderIntroBack(questions[0]);
        gsap.set(activeCard, { rotationX: 0, zIndex: 3 });
        gsap.set(nextCard, { rotationX: 0, zIndex: 2 });
        gsap.set('.top-half, .bottom-half', { opacity: 0 });
        gsap.set(introCover, { height: 320, top: 0, y: 0 });

        // Settle layout once. The visible movement uses only transforms; the
        // cover never follows a percentage of a changing-height parent.
        notepad.classList.add('expanded');
        stage.classList.add('expanded', 'opening');
        const quizScale = parseFloat(getComputedStyle(bookFrame).scale) || 1;
        gsap.set(notepad, {
            opacity: 1,
            y: (oldTop - bookFrame.offsetTop + oldY * oldScale) / quizScale,
            x: oldX * oldScale / quizScale,
            scale: oldScale / quizScale
        });
        const brandLogo = document.getElementById('brand-logo');
        gsap.set(brandLogo, { opacity: 0, y: -12 });

        openingTimeline = gsap.timeline({
            onComplete: () => {
                introCover.style.display = 'none';
                gsap.set('.top-half', { opacity: 1 });
                renderTopContent(questions[0]);
                triggerCardEntranceAnimation(0);
                enableTopHalfSwipeBack();
                stage.classList.remove('opening');
                isFlipping = false;
                openingTimeline = null;
            }
        });
        openingTimeline
            .to(introContentBelow, { opacity: 0, duration: 0.18,
                onComplete: () => { introContentBelow.style.display = 'none'; } }, 0)
            .to(notepad, { x: 0, y: 0, scale: 1, rotation: 0,
                duration: 0.48, ease: 'power2.inOut' }, 0)
            .to(introCover, { y: 320, rotationX: 0,
                duration: 0.48, ease: 'power2.inOut' }, 0)
            .to(brandLogo, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, 0.18)
            .set('.bottom-half', { opacity: 1 }, 0.48)
            .call(() => {
                pageFlipAudio.currentTime = 0;
                playFlipSound();
            }, [], 0.7)
            .to(introCover, { rotationX: 180, transformOrigin: 'top center',
                duration: 0.8, ease: 'power2.inOut', onUpdate: hideCoverFrontWhenTurned }, 0.48);
    }

    // Add click handler to start button
    startBtn.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent event from bubbling to intro cover
        startQuiz();
    });

    // Add click and swipe handlers to intro cover
    if (introCover) {
        // Click handler
        introCover.addEventListener('click', (e) => {
            // Don't trigger if clicking on the start button
            if (e.target.closest('#start-btn')) {
                return;
            }
            startQuiz();
        });

        // Touch/swipe handlers
        let touchStartY = 0;
        let touchStartTime = 0;

        introCover.addEventListener('touchstart', (e) => {
            touchStartY = e.touches[0].clientY;
            touchStartTime = Date.now();
        }, { passive: true });

        introCover.addEventListener('touchend', (e) => {
            const touchEndY = e.changedTouches[0].clientY;
            const touchEndTime = Date.now();
            const swipeDistance = Math.abs(touchStartY - touchEndY);
            const touchDuration = touchEndTime - touchStartTime;

            // If it's a tap (small movement) or a swipe (any direction), start quiz
            if (swipeDistance < 50 || touchDuration < 300) {
                e.preventDefault();
                startQuiz();
            }
        }, { passive: false });
    }
}

// Render question on intro back
function renderIntroBack(qData) {
    const backContent = document.getElementById('intro-back-content');
    backContent.querySelector('.question-text').innerHTML = qData.text;

    const optsContainer = backContent.querySelector('.options-container');
    optsContainer.innerHTML = '';

    qData.options.forEach((opt) => {
        const btn = document.createElement('button');
        btn.classList.add('option-btn', 'py-4', 'px-4', 'rounded-full', 'text-base/5', 'font-bold', 'opacity-0');
        btn.innerText = opt;
        // Don't override opacity - let it stay 0 so it's hidden on the back
        optsContainer.appendChild(btn);
    });

    // Apply foreground color to the intro-back-content container
    if (qData.foreroundColor) {
        gsap.to(backContent, {
            backgroundColor: qData.foreroundColor,
            duration: 0.6,
            ease: "power2.out"
        });
    }
}

// New function to animate the visible top content
function animateTopContent() {
    const indicator = topContent.querySelector('.carousel-indicator');
    const questionEl = topContent.querySelector('.question-text');
    const buttons = topContent.querySelectorAll('.option-btn');

    // Animate carousel indicator
    if (indicator) {
        gsap.fromTo(indicator,
            { opacity: 0, y: -10 },
            { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" }
        );
    }

    // Animate question text - faster and snappier
    gsap.fromTo(questionEl,
        { opacity: 0, y: -20 },
        { opacity: 1, y: 0, duration: 0.3, ease: "power2.out", delay: 0.1 }
    );

    // Staggered animation for buttons - faster stagger
    buttons.forEach((btn, i) => {
        gsap.fromTo(btn,
            { opacity: 0, y: 20 },
            { opacity: 1, y: 0, duration: 0.25, delay: 0.1 + (i * 0.05), ease: "power2.out" }
        );
    });

    // Enable gesture zone after options appear (so user can try to swipe and get vibration feedback)
    // But don't show the hint yet - that happens after answering
    setTimeout(() => {
        enableFlipInteraction(false); // false = don't show hint
    }, 300);
}

// Function to update carousel indicator
function updateCarouselIndicator() {
    const indicator = topContent?.querySelector('.carousel-indicator');
    const dotsContainer = indicator?.querySelector('.carousel-dots');

    if (!indicator || !dotsContainer) return;

    const totalQuestions = questions.length;
    const totalPages = totalQuestions + 1; // Questions + outro
    const isOutroState = currentQuestionIndex >= totalQuestions;

    // Determine current page number (1-based)
    let currentPage;
    if (isOutroState) {
        currentPage = totalPages; // Outro is the last page
    } else {
        currentPage = currentQuestionIndex + 1; // Current question (1-based)
    }

    // Clear existing dots
    dotsContainer.innerHTML = '';

    // Calculate which dots to show (up to 2 on each side of active)
    const startPage = Math.max(1, currentPage - 2);
    const endPage = Math.min(totalPages, currentPage + 2);

    // Create dots only for visible range
    for (let pageNumber = startPage; pageNumber <= endPage; pageNumber++) {
        const dot = document.createElement('div');
        dot.classList.add('carousel-dot');

        // Calculate distance from active page
        const distance = Math.abs(pageNumber - currentPage);

        if (pageNumber === currentPage) {
            // Active dot
            dot.classList.add('active');
            dot.setAttribute('data-progress', `${currentPage}/${totalPages}`);
        } else if (distance === 2) {
            // Second dot from active - smaller and lower opacity
            dot.classList.add('secondary');
        }
        // distance === 1 dots remain default size and opacity

        dotsContainer.appendChild(dot);
    }
}

function renderTopContent(qData) {
    // New question (or outro) is being rendered; reset answered flag for questions
    if (qData) {
        hasAnsweredCurrentQuestion = false;
    }

    if (!qData) {
        // Note: outro-top.png is set in flipPage's onComplete callback after flip finishes
        // outro-bottom.png is set on nextCard before flip, and on activeCard in renderCard

        // Change body background color for outro state
        tweenPageColor(outroData.backgroundColor);

        // Show the replay and share buttons in the navbar. Sharing is offered only here,
        // on the final page, where there is a whole year to show.
        [replayBtn, document.getElementById('share-btn')].filter(Boolean).forEach(btn => {
            gsap.to(btn, {
                opacity: 1,
                duration: 0.4,
                ease: "power2.out",
                onStart: () => {
                    btn.style.pointerEvents = 'auto';
                }
            });
        });

        // Show landing page and enable scrolling
        const landingPage = document.getElementById('landing-page');
        if (landingPage) {
            landingPage.classList.remove('hidden');
            gsap.fromTo(landingPage,
                { opacity: 0, y: 30 },
                { opacity: 1, y: 0, duration: 0.6, delay: 0.3, ease: "power2.out" }
            );

            // Show scroll indicator after landing page animates in
            const scrollIndicator = document.getElementById('landing-scroll-indicator');
            if (scrollIndicator) {
                gsap.to(scrollIndicator, {
                    opacity: 1,
                    duration: 0.5,
                    delay: 0.8,
                    ease: "power2.out"
                });

                // Hide scroll indicator on first scroll
                let scrollIndicatorHidden = false;
                const hideScrollIndicator = () => {
                    if (scrollIndicatorHidden) return;
                    scrollIndicatorHidden = true;

                    gsap.to(scrollIndicator, {
                        opacity: 0,
                        duration: 0.3,
                        ease: "power2.out"
                    });

                    // Remove all listeners
                    window.removeEventListener('scroll', hideScrollIndicator);
                    document.removeEventListener('scroll', hideScrollIndicator);
                    document.removeEventListener('touchmove', hideScrollIndicator);
                    document.removeEventListener('touchstart', hideOnTouchStart);
                };

                // Touch start handler - hide if user scrolls down
                const hideOnTouchStart = (e) => {
                    // Small delay to detect scroll intent
                    setTimeout(() => {
                        if (window.scrollY > 10 || document.documentElement.scrollTop > 10) {
                            hideScrollIndicator();
                        }
                    }, 100);
                };

                // Add multiple listeners for iOS compatibility
                window.addEventListener('scroll', hideScrollIndicator, { passive: true });
                document.addEventListener('scroll', hideScrollIndicator, { passive: true });
                document.addEventListener('touchmove', hideScrollIndicator, { passive: true });
                document.addEventListener('touchstart', hideOnTouchStart, { passive: true });

                // Also hide after a short delay if user has scrolled at all
                setTimeout(() => {
                    if (window.scrollY > 10 || document.documentElement.scrollTop > 10) {
                        hideScrollIndicator();
                    }
                }, 2000);
            }
        }

        // Make stage scrollable
        if (stage) {
            stage.style.overflow = 'visible';
            stage.style.minHeight = 'auto';
            stage.classList.add('outro-scrollable');
        }

        // Add background to navbar for outro
        const topNav = document.querySelector('.top-nav');
        if (topNav) {
            topNav.classList.add('outro-active');
        }

        // Enable body scroll
        document.body.style.overflow = 'auto';
        document.body.style.overflowX = 'hidden';

        // Use custom HTML template for top half outro
        const outroTopTemplate = document.getElementById('outro-top-template');
        if (outroTopTemplate) {
            // Clone the template content (the inner div)
            const templateContent = outroTopTemplate.querySelector('.outro-top-content');
            if (templateContent) {
                const outroTopContent = templateContent.cloneNode(true);

                // Update dynamic content from payment personality
                const titleEl = outroTopContent.querySelector('.outro-top-title');
                const messageEl = outroTopContent.querySelector('.outro-top-message');
                // Use calculated personality or fallback to outroData
                const personality = userPersonality || { title: outroData.title, message: outroData.message };
                if (titleEl) titleEl.textContent = personality.title;
                if (messageEl) messageEl.textContent = personality.message;
                if (RecapTheme.summary) fillSummaryTop(outroTopContent);

                // Clear existing content and insert template
                const questionSection = topContent.querySelector('.question-section');
                if (questionSection) {
                    // Preserve the carousel indicator structure
                    const existingIndicator = questionSection.querySelector('.carousel-indicator');

                    questionSection.innerHTML = '';

                    // Re-add the carousel indicator if it existed
                    if (existingIndicator) {
                        questionSection.appendChild(existingIndicator);
                    } else {
                        // Create indicator structure if it doesn't exist
                        const indicatorDiv = document.createElement('div');
                        indicatorDiv.className = 'carousel-indicator flex items-center justify-center gap-2 mb-6 opacity-0';
                        indicatorDiv.innerHTML = '<div class="carousel-dots flex items-center gap-2 relative"></div>';
                        questionSection.appendChild(indicatorDiv);
                    }

                    questionSection.appendChild(outroTopContent);

                    // Update carousel indicator for outro (after structure is in place)
                    updateCarouselIndicator();

                    // Animate elements with staggered entry
                    const p1 = outroTopContent.querySelector('p:first-of-type');
                    const h2 = outroTopContent.querySelector('h2');
                    const p2 = outroTopContent.querySelector('p:last-of-type');

                    // Set initial state for all elements
                    gsap.set([p1, h2, p2], {
                        opacity: 0,
                        y: 20
                    });

                    // Animate carousel indicator
                    const indicator = questionSection.querySelector('.carousel-indicator');
                    if (indicator) {
                        gsap.fromTo(indicator,
                            { opacity: 0, y: -10 },
                            { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" }
                        );
                    }

                    // Staggered animation
                    const tl = gsap.timeline();
                    tl.to(p1, {
                        opacity: 1,
                        y: 0,
                        duration: 0.4,
                        ease: "power2.out"
                    })
                        .to(h2, {
                            opacity: 1,
                            y: 0,
                            duration: 0.4,
                            ease: "power2.out"
                        }, "-=0.3")
                        .to(p2, {
                            opacity: 1,
                            y: 0,
                            duration: 0.4,
                            ease: "power2.out"
                        }, "-=0.3");
                }
            }
        } else {
            // Fallback to old method if template doesn't exist
            topContent.querySelector('.question-text').innerText = "That's a wrap!";
            topContent.querySelector('.options-container').innerHTML = "<p class='text-center mt-5'>See you in 2027!</p>";
        }
        return;
    }

    // Update carousel indicator
    updateCarouselIndicator();

    const questionEl = topContent.querySelector('.question-text');
    if (!questionEl) {
        console.error('question-text element not found in topContent!');
        return;
    }
    questionEl.innerHTML = qData.text;

    const optsContainer = topContent.querySelector('.options-container');
    if (!optsContainer) {
        console.error('options-container element not found in topContent!');
        return;
    }
    optsContainer.innerHTML = '';

    qData.options.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.classList.add('option-btn', 'py-4', 'px-4', 'rounded-full', 'text-base/5', 'font-bold', 'opacity-0');
        btn.innerText = opt;
        btn.onclick = () => handleAnswer(i, btn, qData);
        addClickScaleAnimation(btn); // Add scale animation
        optsContainer.appendChild(btn);
    });

    // Apply background color from question data
    if (qData.backgroundColor) {
        tweenPageColor(qData.backgroundColor);
    }

    // Apply foreground color to the content-container
    // Use gsap.set (instant) since color was already set before flip started
    if (qData.foreroundColor && topContent) {
        gsap.set(topContent, {
            backgroundColor: qData.foreroundColor
        });
    }

    // Trigger animation after content is rendered
    animateTopContent();

    // Disable gesture zone until question is answered and trivia is shown
    const gestureZone = document.getElementById('gesture-zone');
    if (gestureZone) {
        gestureZone.style.pointerEvents = 'none';
    }
}

// Function to clear/reset a card's content (used when card becomes hidden)
function clearCard(cardElement) {
    if (!cardElement) return;

    // Clear illustration placeholder - remove any outro template content
    const illustrationPlaceholder = cardElement.querySelector('.illustration-placeholder');
    if (illustrationPlaceholder) {
        // Remove any outro template that might be there
        const outroContent = illustrationPlaceholder.querySelector('.outro-content');
        if (outroContent) {
            outroContent.remove();
        }
        // Clear background image
        illustrationPlaceholder.style.backgroundImage = '';
        illustrationPlaceholder.style.backgroundSize = '';
        illustrationPlaceholder.style.backgroundPosition = '';
        illustrationPlaceholder.style.backgroundRepeat = '';
        illustrationPlaceholder.innerHTML = '';
    }

    // Clear trivia text
    const triviaTextEl = cardElement.querySelector('.trivia-text');
    if (triviaTextEl) {
        triviaTextEl.innerText = '';
        triviaTextEl.innerHTML = '';
    }

    // Clear back content (question)
    const backContainer = cardElement.querySelector('.back-content');
    if (backContainer) {
        const questionText = backContainer.querySelector('.question-text');
        const optionsContainer = backContainer.querySelector('.options-container');
        if (questionText) questionText.innerText = '';
        if (optionsContainer) optionsContainer.innerHTML = '';
    }

}

// New function to render both Front (Illus) and Back (Next Q) of a card
/* Streak card, Pixel-fi theme: six dominoes stand in a row (their pips count up,
   1|2 to 6|6), then topple left to right as one chain reaction. Each domino tips over
   its bottom-right corner, hits the next and stays leaning on it, so the whole row
   moves together, gathering speed, until the last one falls flat on the floor and the
   rest come to rest leaning down the line. Units are the scene's art pixels (208x200).
   Sprites: assets/themes/pixel/streak/domino-1..6.png (pixel-build/gen/clean.py, which
   also clears the three that used to be painted into scene-4). Every phone shows the
   scene from art x 6.5 to 201.5, so the row starts at 31 and is spaced to leave open
   floor on the right where the last one lands (its far end just past the edge). pixel-build/pipeline.js
   draws the same resting pose in the share image, so keep it in step with STREAK. */
const STREAK = {
    w: 23, h: 50,                                          // a domino's body
    floor: 156,                                            // the row the dominoes stand on
    pivots: [31, 59, 87, 115, 143, 171],                   // x of each bottom-right corner, where it tips
    sparkles: [[48, 92, 2], [92, 84, 3], [136, 92, 2], [188, 114, 3]]   // x, y, arm width
};

// The four corners of domino i leaning `deg` degrees to the right about its pivot.
function streakCorners(i, deg) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const px = STREAK.pivots[i], py = STREAK.floor, { w, h } = STREAK;
    return [[0, 0], [-w, 0], [-w, -h], [0, -h]].map(([x, y]) => [px + x * c - y * s, py + x * s + y * c]);
}
// Do two dominoes' bodies overlap? (Separating-axis test on the two rectangles.)
function streakOverlap(p, q) {
    for (const poly of [p, q]) {
        for (let k = 0; k < 2; k++) {
            const [x1, y1] = poly[k], [x2, y2] = poly[k + 1];
            const nx = y1 - y2, ny = x2 - x1;
            const span = pts => pts.map(([x, y]) => x * nx + y * ny);
            const a = span(p), b = span(q);
            if (Math.max(...a) <= Math.min(...b) + 1e-6 || Math.max(...b) <= Math.min(...a) + 1e-6) return false;
        }
    }
    return true;
}
// How far domino i leans when it rests against domino i+1 leaning `next` degrees
// (the first angle at which they would touch). Without a next domino it lies flat.
function streakLeanOn(i, next) {
    if (i >= STREAK.pivots.length - 1) return 90;
    const other = streakCorners(i + 1, next);
    const hits = a => streakOverlap(streakCorners(i, a), other);
    let lo = 0, hi = 90;
    if (!hits(hi)) return 90;
    for (let step = 0; step < 90; step += 2) if (hits(step + 2)) { lo = step; hi = step + 2; break; }
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (hits(mid)) hi = mid; else lo = mid; }
    return lo;
}
// The row while domino `front` leans `deg` degrees: the ones behind it lean on each
// other down the line, the ones ahead are still standing.
function streakAngles(front, deg) {
    const angles = STREAK.pivots.map(() => 0);
    angles[front] = deg;
    for (let i = front - 1; i >= 0; i--) angles[i] = streakLeanOn(i, angles[i + 1]);
    return angles;
}
// How far each domino tips before it hits the next one (the last one: to the floor).
const STREAK_HIT = STREAK.pivots.map((_, i) => streakLeanOn(i, 0));
const STREAK_LAST = STREAK.pivots.length - 1;

function poseStreak(stage, front, deg) {
    const angles = streakAngles(front, deg);
    stage.querySelectorAll('.streak-domino').forEach(el => {
        el.style.transform = `rotate(${angles[el.dataset.i].toFixed(2)}deg)`;
    });
}

function restStreak(stage) {
    stage.streakFall?.kill();
    poseStreak(stage, STREAK_LAST, 90);
    stage.querySelectorAll('.streak-sparkle').forEach(el => gsap.set(el, { opacity: 1, scale: 1 }));
}

/* The topple, as a timeline: the first domino is nudged and tips slowly, each hit
   hands the next one a little more speed, and every hit gives a short clack (and a
   tiny haptic tick where the phone allows it). The last one slams onto the floor with
   a small bounce, the row settles, and the sparkles pop. About 2.3 s in all. */
function toppleStreak(stage) {
    stage.streakFall?.kill();
    poseStreak(stage, 0, 0);
    const state = { front: 0, deg: 0 };
    const pose = () => poseStreak(stage, state.front, state.deg);
    const hit = n => {
        RecapTheme.sound('domino', n);
        if (!reducedMotion) navigator.vibrate?.(8);
    };
    const tl = gsap.timeline({ delay: 0.15 });
    // A nudge: the first domino wobbles forward a touch, as if flicked, then goes.
    tl.to(state, { deg: 3, duration: 0.14, ease: 'sine.out', onUpdate: pose })
        .to(state, { deg: 0.5, duration: 0.12, ease: 'sine.inOut', onUpdate: pose });
    // The first gathers speed from the nudge; after that the chain runs on at a steady,
    // slightly quickening pace (linear within each step, so it never stalls at a hit).
    const durations = [0.42, 0.26, 0.24, 0.22, 0.2];
    for (let i = 0; i < STREAK_LAST; i++) {
        tl.add(() => { state.front = i; })
            .to(state, { deg: STREAK_HIT[i], duration: durations[i], ease: i ? 'none' : 'power2.in', onUpdate: pose })
            .add(() => { hit(i); state.front = i + 1; state.deg = 0; });
    }
    // The last one has nothing to lean on: it falls flat, bounces once, and settles.
    tl.to(state, { deg: 90, duration: 0.4, ease: 'power1.in', onUpdate: pose })
        .add(() => hit(STREAK_LAST))
        .to(state, { deg: 84, duration: 0.09, ease: 'power1.out', onUpdate: pose })
        .to(state, { deg: 90, duration: 0.11, ease: 'power1.in', onUpdate: pose })
        .to(stage.querySelectorAll('.streak-sparkle'), {
            opacity: 1, scale: 1, duration: 0.25, stagger: 0.07, ease: 'back.out(3)'
        }, '-=0.05');
    stage.streakFall = tl;
}

function buildStreakStage(placeholder) {
    const stage = document.createElement('div');
    stage.className = 'streak-stage';
    // First domino last, so it lies on top of the one it leans on.
    STREAK.pivots.map((x, i) => i).reverse().forEach(i => {
        const domino = document.createElement('img');
        domino.src = appVersioned(`assets/themes/pixel/streak/domino-${i + 1}.png`);
        domino.className = 'streak-domino';
        domino.dataset.i = i;
        domino.alt = '';
        domino.style.left = `${(STREAK.pivots[i] - 24) / 208 * 100}%`;
        stage.appendChild(domino);
    });
    STREAK.sparkles.forEach(([x, y, arm]) => {
        const sparkle = document.createElement('div');
        sparkle.className = 'streak-sparkle';
        // Width and height both set (the stage is 208:200), since older webviews lack aspect-ratio.
        sparkle.style.cssText = `left: ${(x - arm * 1.5) / 208 * 100}%; top: ${(y - arm * 1.5) / 200 * 100}%; width: ${arm * 3 / 208 * 100}%; height: ${arm * 3 / 200 * 100}%;`;
        gsap.set(sparkle, { opacity: 0, scale: 0 });
        stage.appendChild(sparkle);
    });
    // The scene without any painted dominoes, set here rather than left to theme.js, so a
    // stale cached copy of the old scene (three dominoes painted in) can never show behind.
    placeholder.style.backgroundImage = `url("${appVersioned('assets/themes/pixel/px/illustration4.png')}")`;
    // The scene is a cover-fitted background (centre top); lay the stage exactly over it.
    const fit = () => {
        const pw = placeholder.clientWidth, ph = placeholder.clientHeight;
        if (!pw || !ph) return;
        const scale = Math.max(pw / 624, ph / 600);
        stage.style.width = `${624 * scale}px`;
        stage.style.height = `${600 * scale}px`;
        stage.style.left = `${(pw - 624 * scale) / 2}px`;
    };
    placeholder.appendChild(stage);
    fit();
    new ResizeObserver(fit).observe(placeholder);
    return stage;
}

function renderCard(cardElement, index) {
    // Handle outro case (index >= questions.length)
    const qData = (index < questions.length) ? questions[index] : null;
    const nextQData = (index + 1 < questions.length) ? questions[index + 1] : null;

    const cardId = cardElement?.id || 'unknown';
    const isActiveCard = (cardElement === activeCard);
    const activeCardId = activeCard?.id || 'unknown';

    // CRITICAL: Never render outro on activeCard if we're still on a valid question
    // This is the MOST IMPORTANT guard - it prevents 🎉 from appearing on Q3
    if (index >= questions.length) {
        // Trying to render outro
        if (isActiveCard || cardId === activeCardId) {
            // This is the activeCard (check both reference and ID)
            if (currentQuestionIndex < questions.length) {
                console.error(`🚫 BLOCKED: Attempted to render outro on activeCard (${cardId}) while currentQuestionIndex (${currentQuestionIndex}) < questions.length (${questions.length})`);
                console.error('This would overwrite a valid question illustration with 🎉. BLOCKING COMPLETELY!');
                return; // Don't render outro on activeCard when we're still on a valid question
            } else {
            }
        }
    }

    // Front: Illustration & Trivia
    const illustrationPlaceholder = cardElement.querySelector('.illustration-placeholder');
    if (!illustrationPlaceholder) {
        console.error('illustration-placeholder not found!');
        return;
    }

    if (qData) {
        if (isActiveCard && index !== currentQuestionIndex) {
            console.error(`🚨 CRITICAL ERROR: Rendering index ${index} on activeCard, but currentQuestionIndex is ${currentQuestionIndex}!`);
        }

        // FORCE CLEAR any emoji or existing content
        illustrationPlaceholder.innerHTML = '';

        // Remove any existing img elements
        const existingImg = illustrationPlaceholder.querySelector('img');
        if (existingImg) {
            existingImg.remove();
        }

        // Set illustration as background image with cover sizing
        illustrationPlaceholder.style.backgroundImage = `url(${qData.illustration})`;
        illustrationPlaceholder.style.backgroundSize = 'cover';
        illustrationPlaceholder.style.backgroundPosition = 'center top';
        illustrationPlaceholder.style.backgroundRepeat = 'no-repeat';

        // Card 1 special: Add currency note overlay with floating animation
        // Check by illustration path since IDs are now dynamic
        if (qData.illustration === 'assets/illustration1.png') {
            // Create container for centered overlays
            const overlayContainer = document.createElement('div');
            overlayContainer.className = 'card-overlay-container';
            overlayContainer.id = 'card1-overlay-container';

            // Create currency note overlay
            const currencyNote = document.createElement('img');
            currencyNote.src = 'assets/currency-note.png';
            currencyNote.className = 'currency-note-overlay';
            currencyNote.id = 'card1-currency-note';
            currencyNote.style.cssText = 'width: 80%; max-width: 280px;';
            overlayContainer.appendChild(currencyNote);

            // Set initial state for entrance animation (hidden and translated down)
            gsap.set(overlayContainer, { opacity: 0, y: 20 });

            illustrationPlaceholder.appendChild(overlayContainer);

            // Animate currency note entrance (slide up with fade)
            gsap.to(overlayContainer, {
                opacity: 1,
                y: 0,
                duration: 0.6,
                delay: 0.2,
                ease: "power2.out"
            });

            // Create hidden product/vehicle overlay (will be shown after answer)
            const revealImage = getCard1RevealImage(userTotalSpends, userSegment);
            if (revealImage) {
                const productContainer = document.createElement('div');
                productContainer.className = 'card-overlay-container';
                productContainer.id = 'card1-product-container';
                productContainer.style.opacity = '0';

                const productOverlay = document.createElement('img');
                productOverlay.src = revealImage;
                productOverlay.className = 'product-overlay';
                productOverlay.id = 'card1-product-reveal';
                productOverlay.style.cssText = 'width: 100%;';
                productContainer.appendChild(productOverlay);

                illustrationPlaceholder.appendChild(productContainer);
            }
        }

        // Card 2 special: Smartphone with floating bubbles
        if (qData.illustration === 'assets/illustration2.png') {
            // Create container for smartphone and bubbles
            const card2Container = document.createElement('div');
            card2Container.className = 'card-overlay-container';
            card2Container.id = 'card2-overlay-container';
            // Set initial hidden state in inline styles to prevent flash
            card2Container.style.cssText = 'flex-direction: column; opacity: 0; transform: translateY(30px);';

            // Create smartphone
            const smartphone = document.createElement('img');
            smartphone.src = 'assets/smartphone.png';
            smartphone.className = 'smartphone-overlay';
            smartphone.id = 'card2-smartphone';
            smartphone.style.cssText = 'width: 100%;';
            card2Container.appendChild(smartphone);

            illustrationPlaceholder.appendChild(card2Container);

            // Create bubbles (initially hidden)
            const bubblePositions = [
                { x: '-140px', y: '-30px' },   // Top-left
                { x: '80px', y: '-70px' },    // Top-right
                { x: '-110px', y: '60px' },    // Bottom-left
                { x: '65px', y: '50px' }      // Bottom-right
            ];

            bubblePositions.forEach((pos, index) => {
                const bubble = document.createElement('img');
                bubble.src = `assets/bubble${index + 1}.png`;
                bubble.className = `bubble-overlay bubble-${index + 1}`;
                bubble.id = `card2-bubble-${index + 1}`;
                // Set initial hidden state in inline styles to prevent flash
                bubble.style.cssText = `width: 56px; height: 56px; left: calc(50% + ${pos.x}); top: calc(50% + ${pos.y}); opacity: 0; transform: scale(0);`;
                illustrationPlaceholder.appendChild(bubble);
            });
        }

        // Card 3 special: Fist bump with hearts
        if (qData.illustration === 'assets/illustration6.png') {
            // Create container for fist bump
            const card3Container = document.createElement('div');
            card3Container.className = 'card-overlay-container fist-bump-container';
            card3Container.id = 'card3-overlay-container';

            // Create left hand (green sleeve) - positioned offset initially to prevent overlap
            const leftHand = document.createElement('img');
            leftHand.src = 'assets/l-hand.png';
            leftHand.className = 'fist-hand fist-hand-left';
            leftHand.id = 'card3-left-hand';
            leftHand.style.transform = 'translateX(-70px)'; // Initial offset
            card3Container.appendChild(leftHand);

            // Create right hand (blue sleeve) - positioned offset initially to prevent overlap
            const rightHand = document.createElement('img');
            rightHand.src = 'assets/r-hand.png';
            rightHand.className = 'fist-hand fist-hand-right';
            rightHand.id = 'card3-right-hand';
            rightHand.style.transform = 'translateX(70px)'; // Initial offset
            card3Container.appendChild(rightHand);

            illustrationPlaceholder.appendChild(card3Container);

            // Start fist bump animation immediately
            setTimeout(() => startFistBumpAnimation(), 300);
        }

        // Card 4 special: Calendar with checkmark reveal
        if (qData.illustration === 'assets/illustration3.png') {
            // Create container for calendar
            const card4Container = document.createElement('div');
            card4Container.className = 'card-overlay-container';
            card4Container.id = 'card4-overlay-container';
            // Set initial hidden state for entrance animation
            card4Container.style.cssText = 'opacity: 0; transform: translateY(15px);';

            // Create calendar image
            const calendar = document.createElement('img');
            calendar.src = 'assets/calendar.png';
            calendar.className = 'calendar-overlay';
            calendar.id = 'card4-calendar';
            calendar.style.cssText = 'width: 43%; max-width: 220px; margin-top: 80px;';
            card4Container.appendChild(calendar);

            // Create checkmark overlay (initially hidden via clip-path in CSS)
            const tick = document.createElement('img');
            tick.src = 'assets/calendar-tick.png';
            tick.className = 'calendar-tick-overlay';
            tick.id = 'card4-tick';
            tick.style.cssText = 'width: 20%; max-width: 220px; position: absolute; margin-top: 90px;';
            card4Container.appendChild(tick);

            illustrationPlaceholder.appendChild(card4Container);
        }

        // Card 5 special: Chai glass with steam
        if (qData.illustration === 'assets/illustration5.png') {
            // Create container for chai
            const card5Container = document.createElement('div');
            card5Container.className = 'card-overlay-container';
            card5Container.id = 'card5-overlay-container';
            // Set initial hidden state for entrance animation
            card5Container.style.cssText = 'opacity: 0; transform: translateY(30px);';

            // Create chai glass image
            const chai = document.createElement('img');
            chai.src = 'assets/chai.png';
            chai.className = 'chai-overlay';
            chai.id = 'card5-chai';
            chai.style.cssText = '180px; margin-top: 40px;';
            card5Container.appendChild(chai);

            illustrationPlaceholder.appendChild(card5Container);
            // Note: Steam elements are created dynamically after entrance animation
        }
        // Streak card, Pixel-fi theme: the dominoes that topple (see STREAK)
        if (qData.illustration === 'assets/illustration4.png' && document.documentElement.dataset.theme === 'pixel') {
            buildStreakStage(illustrationPlaceholder);
        }
        // Set trivia text - FORCE update
        const triviaTextEl = cardElement.querySelector('.trivia-text');
        if (triviaTextEl) {
            // Clear any existing trivia-word spans first
            triviaTextEl.innerHTML = '';
            setTriviaText(triviaTextEl, qData); // Set the trivia from qData
            gsap.set(triviaTextEl, { opacity: 0 });
        } else {
            console.error('trivia-text element not found!');
        }

        // Clear any trivia-word elements that might be in the container
        const triviaWords = cardElement.querySelectorAll('.trivia-word');
        if (triviaWords.length > 0) {
            triviaWords.forEach(word => word.remove());
        }
    } else {
        // Outro case - but DOUBLE CHECK we're not rendering on activeCard when we shouldn't
        if (isActiveCard && currentQuestionIndex < questions.length) {
            console.error(`CRITICAL ERROR: Attempted to render outro on activeCard (${cardId}) when currentQuestionIndex (${currentQuestionIndex}) < questions.length (${questions.length})`);
            console.error('This should NEVER happen! Blocking outro render on activeCard.');
            return; // BLOCK the render completely
        }

        // Outro Front - use custom HTML template from HTML file
        const outroTemplate = document.getElementById('outro-template');
        if (outroTemplate) {
            // Set outro-bottom.png background image on illustration-placeholder
            illustrationPlaceholder.style.backgroundImage = 'url(assets/outro-bottom.png)';
            illustrationPlaceholder.style.backgroundSize = 'cover';
            illustrationPlaceholder.style.backgroundPosition = 'center top';
            illustrationPlaceholder.style.backgroundRepeat = 'no-repeat';

            // Clone the template
            const outroContent = outroTemplate.cloneNode(true);
            outroContent.style.display = 'block';
            outroContent.id = ''; // Remove ID from clone

            // Replace illustration placeholder with custom outro content
            // This clears any existing images, so we don't need to hide them separately
            illustrationPlaceholder.innerHTML = '';
            illustrationPlaceholder.appendChild(outroContent);
            if (RecapTheme.summary) fillSummaryBottom(outroContent);

            // Set emoji sprite if there's an outro-emoji element
            const outroEmojiEl = outroContent.querySelector('.outro-emoji .emoji-sprite');
            if (outroEmojiEl) {
                const outroSprite = createEmojiSprite('🎉', '76px');
                outroEmojiEl.parentNode.replaceChild(outroSprite, outroEmojiEl);
            }

            // Note: We don't hide images here anymore since we cleared innerHTML
            // The image inside outroContent will be visible

            // Clear trivia text
            const triviaTextEl = cardElement.querySelector('.trivia-text');
            if (triviaTextEl) {
                triviaTextEl.innerText = '';
            }

            // Animate outro content with staggered entry
            const outroMessage = outroContent.querySelector('.outro-message');
            const outroShareBtn = outroContent.querySelector('.outro-share-btn');

            // Set initial state for message
            if (outroMessage) {
                gsap.set(outroMessage, {
                    opacity: 0,
                    y: 20
                });
            }

            // Set initial state for share button
            if (outroShareBtn) {
                gsap.set(outroShareBtn, {
                    opacity: 0,
                    y: 20
                });
                // Add click scale animation
                addClickScaleAnimation(outroShareBtn);
                // Add share click handler
                outroShareBtn.addEventListener('click', handleShare);
            }

            // Staggered animation
            const tl = gsap.timeline({ delay: 0.2 }); // Small delay after card appears
            if (outroMessage) {
                tl.to(outroMessage, {
                    opacity: 1,
                    y: 0,
                    duration: 0.4,
                    ease: "power2.out"
                });
            }
            if (outroShareBtn) {
                tl.to(outroShareBtn, {
                    opacity: 1,
                    y: 0,
                    duration: 0.4,
                    ease: "power2.out"
                }, "-=0.3"); // Start slightly before previous element finishes
            }
        } else {
            // Fallback to old method if template doesn't exist
            illustrationPlaceholder.innerHTML = '';
            const outroSprite = createEmojiSprite('🎉', '76px');
            illustrationPlaceholder.appendChild(outroSprite);
            // Clear background image for outro
            illustrationPlaceholder.style.backgroundImage = '';
            illustrationPlaceholder.style.backgroundSize = '';
            illustrationPlaceholder.style.backgroundPosition = '';
            illustrationPlaceholder.style.backgroundRepeat = '';
            const triviaTextEl = cardElement.querySelector('.trivia-text');
            if (triviaTextEl) {
                triviaTextEl.innerText = '';
            }
        }
    }

    // Back: Next Question
    const backContainer = cardElement.querySelector('.back-content');
    if (nextQData && backContainer) {
        const questionTextEl = backContainer.querySelector('.question-text');
        if (questionTextEl) {
            questionTextEl.innerHTML = nextQData.text;
        }
        const optsContainer = backContainer.querySelector('.options-container');
        if (optsContainer) {
            optsContainer.innerHTML = '';
            nextQData.options.forEach((opt) => {
                const btn = document.createElement('button');
                btn.classList.add('option-btn', 'py-4', 'px-4', 'rounded-full', 'text-base/5', 'font-bold', 'opacity-0');
                btn.innerText = opt;
                // No click handler needed on the back face, it's just visual during flip
                optsContainer.appendChild(btn);
            });
        }

        // Apply foreground color to the .card-back div
        const cardBack = cardElement.querySelector('.card-back');
        if (cardBack && nextQData.foreroundColor) {
            gsap.to(cardBack, {
                backgroundColor: nextQData.foreroundColor,
                duration: 0.6,
                ease: "power2.out"
            });
        }
    } else {
        // Outro Back - no next question yet, clear content
        if (backContainer) {
            backContainer.innerHTML = '';
        }
        // Do not set wrap text here; outro will be shown on separate card after last flip
    }
}

function handleAnswer(selectedIndex, btnElement, questionData) {
    // Ignore taps while flipping or if this question has already been answered
    if (isFlipping || hasAnsweredCurrentQuestion) return;
    hasAnsweredCurrentQuestion = true;

    const isCorrect = selectedIndex === questionData.correctIndex;

    // Store the user's answer for this question (for back navigation)
    userAnswers[currentQuestionIndex] = {
        selectedIndex: selectedIndex,
        isCorrect: isCorrect
    };

    const correctMessages = [
        { text: "Spot on!", emoji: "🎯" },
        { text: "Nailed it!", emoji: "😎" },
        { text: "You got it!", emoji: "🌟" },
        { text: "Correct!", emoji: "✅" },
        { text: "Awesome!", emoji: "🚀" }
    ];
    const wrongMessages = [
        { text: "Not quite!", emoji: "😅" },
        { text: "Oops!", emoji: "🙊" },
        { text: "Close one!", emoji: "🤏" },
        { text: "Missed it!", emoji: "❌" },
        { text: "Almost!", emoji: "😬" }
    ];

    if (isCorrect) {
        btnElement.classList.add('correct');
        const randomMsg = correctMessages[Math.floor(Math.random() * correctMessages.length)];
        validationOverlay.querySelector('h3').innerText = randomMsg.text;
        // Replace emoji text with sprite
        const targetIcon = validationOverlay.querySelector('.target-icon');
        targetIcon.innerHTML = ''; // Clear any existing content
        targetIcon.appendChild(createEmojiSprite(randomMsg.emoji, '76px'));
        // Play correct answer sound
        playAnswerSound(true);
        RecapTheme.moment('correct', btnElement);
    } else {
        btnElement.classList.add('wrong');
        const randomMsg = wrongMessages[Math.floor(Math.random() * wrongMessages.length)];
        validationOverlay.querySelector('h3').innerText = randomMsg.text;
        // Replace emoji text with sprite
        const targetIcon = validationOverlay.querySelector('.target-icon');
        targetIcon.innerHTML = ''; // Clear any existing content
        targetIcon.appendChild(createEmojiSprite(randomMsg.emoji, '76px'));
        const allBtns = topContent.querySelectorAll('.option-btn');
        if (allBtns[questionData.correctIndex]) {
            allBtns[questionData.correctIndex].classList.add('correct');
        }
        // Play wrong answer sound
        playAnswerSound(false);
        RecapTheme.moment('wrong', btnElement);
    }

    // After answering once, disable all option buttons for this question
    const optionButtons = topContent.querySelectorAll('.option-btn');
    optionButtons.forEach(btn => {
        btn.disabled = true;
        btn.style.pointerEvents = 'none';
    });

    // Disable gesture zone when answering to prevent swiping during validation/trivia
    const gestureZone = document.getElementById('gesture-zone');
    if (gestureZone) {
        gestureZone.style.pointerEvents = 'none';
    }

    showValidationOverlay(() => {
        // Card 1 special animation: Transition currency note to product/vehicle
        // Check by illustration since card order may change if cards are skipped
        const currentQuestion = questions[currentQuestionIndex];
        if (currentQuestion && currentQuestion.illustration === 'assets/illustration1.png' && userSegment !== 'inactive') {
            triggerCard1RevealAnimation();
        }
        showTriviaAndEnableFlip();
    });
}

function showTriviaAndEnableFlip() {
    const triviaEl = activeCard.querySelector('.trivia-text');

    if (!triviaEl) return;

    // Ensure gesture zone is disabled at the start of trivia display
    const gestureZone = document.getElementById('gesture-zone');
    if (gestureZone) {
        gestureZone.style.pointerEvents = 'none';
    }

    // Get trivia text - it should already be set from renderCard
    let triviaText = triviaEl.innerText || triviaEl.textContent;

    // If trivia text is not set, get it from the current question
    if (!triviaText || !triviaText.trim()) {
        const currentQuestion = questions[currentQuestionIndex];
        if (currentQuestion && currentQuestion.trivia) {
            triviaText = currentQuestion.trivia;
            triviaEl.innerText = triviaText;
        }
    }

    // Make sure trivia element is visible (remove opacity-0 class if present)
    triviaEl.classList.remove('opacity-0');
    gsap.set(triviaEl, { opacity: 1 }); // Make parent visible

    // The countdown, tap and drag start together with the fun fact, not after it.
    enableFlipInteraction();

    if (triviaText && triviaText.trim()) {
        // Split trivia into words and create staggered animation
        const words = triviaText.trim().split(' ');
        // Words inside the card's `triviaHighlight` phrase get the highlight class too.
        const phrase = (questions[currentQuestionIndex]?.triviaHighlight || '').trim().split(' ').filter(Boolean);
        let hlStart = -1;
        for (let i = 0; phrase.length && i + phrase.length <= words.length; i++) {
            if (phrase.every((w, k) => words[i + k].startsWith(w))) { hlStart = i; break; }
        }
        // The highlighted phrase animates in as one token so it reads as a single pill.
        const tokens = hlStart < 0 ? words.map(w => [w, '']) : [
            ...words.slice(0, hlStart).map(w => [w, '']),
            [words.slice(hlStart, hlStart + phrase.length).join(' '), ' trivia-hl'],
            ...words.slice(hlStart + phrase.length).map(w => [w, ''])
        ];
        triviaEl.innerHTML = tokens.map(([word, hl]) =>
            `<span class="trivia-word${hl}" style="opacity: 0; display: inline-block; font-weight: 600;">${word}</span>`
        ).join(' ');

        // Animate words with stagger
        const triviaWords = triviaEl.querySelectorAll('.trivia-word');
        if (triviaWords.length > 0) {
            // Set initial state
            gsap.set(triviaWords, { opacity: 0, y: 10 });
            // Calculate total animation duration: base duration + (number of words - 1) * stagger
            const totalDuration = 0.3 + (triviaWords.length - 1) * 0.05;

            // Animate to final state with stagger
            const triviaTimeline = gsap.to(triviaWords, {
                opacity: 1,
                y: 0,
                duration: 0.3,
                stagger: 0.05,
                ease: "power2.out",
                onComplete: () => {
                    // Enable gesture zone only after trivia animation completes
                    // (already enabled above, when the fun fact started)
                }
            });
        } else {
            // No words to animate, enable immediately
            // (already enabled above, when the fun fact started)
        }
    } else {
        // Fallback: simple fade-in if no text or animation fails
        gsap.to(triviaEl, {
            opacity: 1,
            duration: 0.3,
            onComplete: () => {
                // Enable gesture zone after fade-in completes
                // (already enabled above, when the fun fact started)
            }
        });
    }

    // Check if we're on the last question
    const isLastQuestion = currentQuestionIndex === questions.length - 1;

    if (isLastQuestion) {
        // On last question: set card-back background image to outro-top.png
        const cardBack = activeCard.querySelector('.card-back');
        if (cardBack) {
            cardBack.style.backgroundImage = 'url(assets/outro-top.png)';
            cardBack.style.backgroundSize = 'cover';
            cardBack.style.backgroundPosition = 'center bottom';
            cardBack.style.backgroundRepeat = 'no-repeat';
            gsap.set(cardBack, {
                backgroundImage: 'url(assets/outro-top.png)',
                backgroundSize: 'cover',
                backgroundPosition: 'center bottom',
                backgroundRepeat: 'no-repeat'
            });
        }

        // Force unset background-image on illustration-placeholder of nextCard
        // This is the card that will show the outro after the flip
        // Use setProperty with !important to override CSS default background-image
        const nextCardIllustrationPlaceholder = nextCard.querySelector('.illustration-placeholder');
        if (nextCardIllustrationPlaceholder) {
            nextCardIllustrationPlaceholder.style.setProperty('background-image', 'none', 'important');
            nextCardIllustrationPlaceholder.style.setProperty('background-size', 'unset', 'important');
            nextCardIllustrationPlaceholder.style.setProperty('background-position', 'unset', 'important');
            nextCardIllustrationPlaceholder.style.setProperty('background-repeat', 'unset', 'important');
        }
    } else {
        // Not last question: Set the next question's foreground color on the .card-back div
        const nextQuestionIndex = currentQuestionIndex + 1;
        if (nextQuestionIndex < questions.length) {
            const nextQData = questions[nextQuestionIndex];
            const cardBack = activeCard.querySelector('.card-back');
            if (cardBack && nextQData.foreroundColor) {
                // Set directly on style attribute to ensure it persists and overrides any CSS
                cardBack.style.backgroundColor = nextQData.foreroundColor;
                // Also set with GSAP to ensure it's tracked
                gsap.set(cardBack, {
                    backgroundColor: nextQData.foreroundColor
                });
            }
        }
    }

    // Note: enableFlipInteraction() is now called in the onComplete callback of the trivia animation
    // This ensures the gesture zone is only enabled after trivia finishes displaying
}

// Card 1 animation: Transition from currency note to product/vehicle
function triggerCard1RevealAnimation() {
    const overlayContainer = document.getElementById('card1-overlay-container');
    const productContainer = document.getElementById('card1-product-container');

    if (!overlayContainer) return;

    // Mark that the reveal animation has been triggered (for back navigation)
    card1RevealTriggered = true;

    // Sequential animation: fade out currency note container, then fade in product container
    const tl = gsap.timeline();

    // Fade out currency note container
    tl.to(overlayContainer, {
        opacity: 0,
        scale: 0.9,
        duration: 0.5,
        ease: "power2.out",
        onComplete: () => {
            overlayContainer.style.display = 'none';
        }
    });

    // Fade in product/vehicle container (if exists - not for inactive users)
    if (productContainer) {
        tl.to(productContainer, {
            opacity: 1,
            duration: 0.5,
            ease: "power2.out"
        });
    }
}

// Fist bump animation timeline (stored so it can be stopped)
let fistBumpTimeline = null;

// Start the repeating fist bump animation with hearts
function startFistBumpAnimation() {
    const container = document.getElementById('card3-overlay-container');
    const leftHand = document.getElementById('card3-left-hand');
    const rightHand = document.getElementById('card3-right-hand');

    if (!container || !leftHand || !rightHand) return;

    // Stop any existing animation
    stopFistBumpAnimation();

    // Initial positions: hands separated (larger fists need more separation)
    gsap.set(leftHand, { x: -70, y: 0 });
    gsap.set(rightHand, { x: 70, y: 0 });

    // Create repeating fist bump animation
    fistBumpTimeline = gsap.timeline({ repeat: -1, repeatDelay: 1.5 });

    // Simple fist bump sequence: come in → bump → go back
    fistBumpTimeline
        // 1. Both hands move toward center
        .to(leftHand, { x: -40, duration: 0.3, ease: "power2.in" }, 0)
        .to(rightHand, { x: 40, duration: 0.3, ease: "power2.in" }, 0)
        // 2. Spawn heart on bump
        .call(() => {
            spawnHeartParticle(container);
        })
        // 3. Hold briefly, then move back out
        .to(leftHand, { x: -70, duration: 0.4, ease: "power2.out" }, "+=0.3")
        .to(rightHand, { x: 70, duration: 0.4, ease: "power2.out" }, "<");
}

// Stop fist bump animation
function stopFistBumpAnimation() {
    if (fistBumpTimeline) {
        fistBumpTimeline.kill();
        fistBumpTimeline = null;
    }
}

// Legacy function name for compatibility
function startHandshakeAnimation() {
    startFistBumpAnimation();
}

function stopHandshakeAnimation() {
    stopFistBumpAnimation();
}

// Tick reveal animation interval (stored so it can be stopped)
let tickRevealInterval = null;

// Start the repeating tick reveal animation
function startTickRevealAnimation() {
    const tick = document.getElementById('card4-tick');
    if (!tick) return;

    // Stop any existing animation
    stopTickRevealAnimation();

    // Function to run the reveal animation
    const runReveal = () => {
        // Remove fade-out class and reset
        tick.classList.remove('fade-out');
        tick.classList.remove('animate-reveal');
        tick.style.clipPath = 'inset(0 100% 0 0)';
        // Force reflow to restart animation
        void tick.offsetWidth;
        tick.classList.add('animate-reveal');
    };

    // Run initial reveal after a short delay
    setTimeout(runReveal, 500);

    // Repeat every 3.5 seconds
    tickRevealInterval = setInterval(() => {
        // First fade out the tick
        tick.classList.add('fade-out');

        // After fade-out completes (0.4s), reset and reveal again
        setTimeout(() => {
            runReveal();
        }, 500);
    }, 3500);
}

// Stop tick reveal animation
function stopTickRevealAnimation() {
    if (tickRevealInterval) {
        clearInterval(tickRevealInterval);
        tickRevealInterval = null;
    }
}

// Spawn a heart particle that floats up and fades
function spawnHeartParticle(container) {
    const heart = document.createElement('img');
    heart.src = 'assets/heart.png';
    heart.className = 'heart-particle';
    heart.style.cssText = `
        width: 64px;
        height: 64px;
        left: calc(50% - 32px);
        top: calc(50% - 70px);
    `;

    container.appendChild(heart);

    // Remove heart after animation completes
    setTimeout(() => {
        heart.remove();
    }, 1000);
}

// Trigger entrance animations for the current card after flip completes
function triggerCardEntranceAnimation(questionIndex) {
    const qData = questions[questionIndex];
    if (!qData) return;

    // Card 2: Smartphone + bubbles (illustration2.png - merchant question)
    if (qData.illustration === 'assets/illustration2.png') {
        const card2Container = document.getElementById('card2-overlay-container');

        if (card2Container) {
            // Animate smartphone entrance (slide up with fade)
            gsap.to(card2Container, {
                opacity: 1,
                y: 0,
                duration: 0.6,
                delay: 0.2,
                ease: "power2.out"
            });
        }

        // Animate bubbles with stagger
        for (let i = 1; i <= 4; i++) {
            const bubble = document.getElementById(`card2-bubble-${i}`);
            if (bubble) {
                gsap.to(bubble, {
                    opacity: 1,
                    scale: 1,
                    duration: 0.4,
                    delay: 0.5 + ((i - 1) * 0.15),
                    ease: "back.out(1.7)"
                });
            }
        }
    }

    // Card 3: Fist bump - animation starts immediately in renderCard (illustration6.png)

    // Card 4: Calendar with checkmark reveal (illustration3.png)
    if (qData.illustration === 'assets/illustration3.png') {
        const card4Container = document.getElementById('card4-overlay-container');
        const tick = document.getElementById('card4-tick');

        if (card4Container) {
            // Animate calendar entrance (subtle slide up with fade)
            gsap.to(card4Container, {
                opacity: 1,
                y: 0,
                duration: 0.5,
                delay: 0.2,
                ease: "power2.out",
                onComplete: () => {
                    // Start the repeating tick reveal animation
                    startTickRevealAnimation();
                }
            });
        }
    }

    // Streak card, Pixel-fi theme: topple the upright row as the card arrives
    const streakStage = activeCard?.querySelector('.streak-stage');
    if (qData.illustration === 'assets/illustration4.png' && streakStage) {
        toppleStreak(streakStage);
    }

    // Card 5: Chai glass with steam (illustration5.png)
    if (qData.illustration === 'assets/illustration5.png') {
        const card5Container = document.getElementById('card5-overlay-container');
        const illustrationPlaceholder = activeCard?.querySelector('.illustration-placeholder');

        if (card5Container && illustrationPlaceholder) {
            // Animate chai glass entrance (slide up with fade)
            gsap.to(card5Container, {
                opacity: 1,
                y: 0,
                duration: 0.6,
                delay: 0.2,
                ease: "power2.out",
                onComplete: () => {
                    // Create steam elements AFTER chai has settled
                    // Each steam has unique size, flip, rotation for variety
                    const steamConfigs = [
                        { x: '-65px', y: '-100px', width: '50px', scaleX: 1, rotate: -5 },     // Left steam - smaller, tilted left
                        { x: '-30px', y: '-100px', width: '70px', scaleX: -1, rotate: 0 },    // Center steam - larger, flipped
                        { x: '15px', y: '-100px', width: '55px', scaleX: 1, rotate: 8 }        // Right steam - medium, tilted right
                    ];

                    steamConfigs.forEach((config, index) => {
                        // Create wrapper div for flip/rotation (won't be affected by CSS animation)
                        const steamWrapper = document.createElement('div');
                        steamWrapper.style.cssText = `
                            position: absolute;
                            left: calc(50% + ${config.x});
                            top: calc(50% + ${config.y});
                            transform: scaleX(${config.scaleX}) rotate(${config.rotate}deg);
                            pointer-events: none;
                        `;
                        steamWrapper.id = `card5-steam-wrapper-${index + 1}`;

                        // Create steam image inside wrapper
                        // DON'T add steam-overlay class yet - it has the animation
                        const steam = document.createElement('img');
                        steam.src = 'assets/steam.png';
                        steam.id = `card5-steam-${index + 1}`;
                        // Set initial styles - NO opacity set, CSS animation will handle it
                        steam.style.cssText = `
                            width: ${config.width};
                            height: auto;
                            position: relative;
                            left: 0;
                            top: 0;
                            transform: scale(0.8);
                            visibility: hidden;
                        `;

                        steamWrapper.appendChild(steam);
                        illustrationPlaceholder.appendChild(steamWrapper);

                        // After staggered delay, show steam and start animation
                        // CSS animation handles the fade-in (0% opacity:0 -> 5% opacity:1)
                        setTimeout(() => {
                            steam.style.visibility = 'visible';
                            steam.classList.add('steam-overlay');
                        }, index * 800);
                    });
                }
            });
        }
    }
}

function showValidationOverlay(onComplete) {
    const content = validationOverlay.querySelector('.validation-content');
    const tl = gsap.timeline({
        onComplete: onComplete
    });

    tl.to(validationOverlay, { autoAlpha: 1, duration: 0.3 })
        .to(content, { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.7)" }, "-=0.2")
        .to(content, { scale: 0.8, opacity: 0, duration: 0.3, delay: 0.4 })
        .to(validationOverlay, { autoAlpha: 0, duration: 0.3 }, "-=0.1");
}

function startPeepAnimation() {
    if (reducedMotion || document.hidden) return;
    peepTimeline = gsap.timeline({ repeat: -1, repeatDelay: 1 });
    peepTimeline.to(introCover, {
        rotationX: 12,
        duration: 0.6,
        ease: "power2.out"
    })
        .to(introCover, {
            rotationX: 0,
            duration: 0.8,
            ease: "power2.out(1, 0.5)"
        });
}

function startBottomHalfNudge() {
    if (reducedMotion || document.hidden) return;
    // Stop any existing nudge animation
    if (bottomHalfNudgeTimeline) {
        bottomHalfNudgeTimeline.kill();
    }

    // Only animate if activeCard exists and we're not in outro state
    if (!activeCard || currentQuestionIndex >= questions.length) return;

    // The page hops: its bottom edge lifts smoothly, lands, and gives one small,
    // soft rebound, then rests. No bounce easing: its rapid rebounds read as jitter.
    // Angles stay at or above 0 so the page never dips into the stack beneath it.
    bottomHalfNudgeTimeline = gsap.timeline({ repeat: -1, repeatDelay: 1.6, delay: 0.4 });
    bottomHalfNudgeTimeline
        .to(activeCard, { rotationX: 18, duration: 0.42, ease: 'power2.out' })
        .to(activeCard, { rotationX: 0, duration: 0.38, ease: 'power2.in' })
        .to(activeCard, { rotationX: 4, duration: 0.2, ease: 'sine.out' })
        .to(activeCard, { rotationX: 0, duration: 0.26, ease: 'sine.inOut' });
}

function stopBottomHalfNudge() {
    if (bottomHalfNudgeTimeline) {
        bottomHalfNudgeTimeline.kill();
        bottomHalfNudgeTimeline = null;
    }
    // Reset rotation
    if (activeCard) {
        gsap.set(activeCard, { rotationX: 0 });
    }
}

function vibrateQuestionSection() {
    if (!notepad) {
        console.warn('vibrateQuestionSection: notepad element not found');
        return;
    }


    // Create a subtle shake/vibration animation using a timeline
    // This ensures the notepad returns to its original -2deg rotation
    const tl = gsap.timeline();
    tl.to(notepad, { rotation: -3, duration: 0.08, ease: "power2.out" })
        .to(notepad, { rotation: 1, duration: 0.08, ease: "power2.out" })
        .to(notepad, { rotation: -3, duration: 0.08, ease: "power2.out" })
        .to(notepad, { rotation: 0, duration: 0.08, ease: "power2.out" }); // Back to original
}

function flipPage(fromAngle = 0) {
    if (isFlipping) {
        console.warn('flipPage called while already flipping, ignoring');
        return;
    }
    if (currentQuestionIndex >= questions.length) {
        console.warn('flipPage called but already past last question, ignoring');
        return;
    }

    // Stop the bottom half nudge animation when flip starts, but turn the page from
    // the angle it is at (mid-hop, or where a drag let go) instead of snapping it flat.
    const currentAngle = Number(gsap.getProperty(activeCard, 'rotationX')) || 0;
    stopBottomHalfNudge();
    if (!fromAngle && currentAngle > 0) fromAngle = currentAngle;
    gsap.set(activeCard, { rotationX: Math.max(0, Math.min(179, fromAngle)) });

    // Stop auto-flip timer
    stopAutoFlipTimer();

    // Stop any card-specific animations
    stopHandshakeAnimation();
    stopTickRevealAnimation();

    // If we're about to flip from the LAST question to the OUTRO,
    // start hiding the notepad::after pseudo-element right as the flip begins.
    // This makes the stacked pages slide up during the transition into the outro.
    if (currentQuestionIndex === questions.length - 1 && notepad) {
        notepad.classList.add('hide-stacked-pages');

        // Pre-set outro-bottom.png on nextCard's illustration-placeholder
        // (nextCard will become activeCard after flip and show the outro)
        const nextCardPlaceholder = nextCard?.querySelector('.illustration-placeholder');
        if (nextCardPlaceholder) {
            nextCardPlaceholder.style.backgroundImage = 'url(assets/outro-bottom.png)';
            nextCardPlaceholder.style.backgroundSize = 'cover';
            nextCardPlaceholder.style.backgroundPosition = 'center top';
            nextCardPlaceholder.style.backgroundRepeat = 'no-repeat';
        }
    }

    isFlipping = true;

    const overlay = activeCard.querySelector('.lighting-overlay');

    // Ensure it's strictly on top
    gsap.set(activeCard, { zIndex: 100 });

    // Play page flip sound with a slight delay
    setTimeout(() => {
        pageFlipAudio.currentTime = 0; // Reset to start
        playFlipSound();
    }, 100); // 100ms delay

    // After a drag the page carries on from where the finger let go.
    const startAngle = Math.max(0, Math.min(179, fromAngle));
    gsap.to(activeCard, {
        duration: startAngle ? Math.max(0.28, 0.8 * (180 - startAngle) / 180) : 0.8, // Faster, snappier flip
        rotationX: 180,
        // REMOVED: This causes the scaling effect (perspective).
        ease: "power2.out", // Snappier easing
        onUpdate: function () {
            // Darken as it flips (simulating shadow)
            const angle = Number(gsap.getProperty(activeCard, 'rotationX')) || 0;
            // Peak darkness halfway through the turn
            const opacity = Math.sin(angle / 180 * Math.PI) * 0.3;
            if (overlay) overlay.style.opacity = opacity;
        },
        onComplete: () => {
            isFlipping = false;

            // Swap roles FIRST
            const temp = activeCard;
            activeCard = nextCard;
            nextCard = temp;


            // CRITICAL: Set z-index AFTER swap to ensure correct stacking
            // The new activeCard (which was underneath) should be on top (z-index: 3)
            gsap.set(activeCard, { zIndex: 3 });
            // Reset the flipped card (old activeCard, now nextCard) to bottom (z-index: 2)
            gsap.set(nextCard, { rotationX: 0, zIndex: 2 });

            // Clear the hidden card's content immediately to prevent stale content from showing
            // This prevents the brief flash of old content during transitions
            clearCard(nextCard);

            // Update content for the NEW active card (which was underneath)
            // It already has the Illustration for Q(i+1) on Front
            // And Question for Q(i+2) on Back

            // Update Top Half Static to match the Question we just revealed (Q(i+1))
            // Increment to the next question
            currentQuestionIndex++;

            // Handle the case where we've completed all questions
            if (currentQuestionIndex >= questions.length) {
                // All questions completed - show outro

                // Set outro-top.png background on topContent AFTER flip completes
                if (topContent) {
                    topContent.style.backgroundImage = 'url(assets/outro-top.png)';
                    topContent.style.backgroundSize = 'cover';
                    topContent.style.backgroundPosition = 'center bottom';
                    topContent.style.backgroundRepeat = 'no-repeat';
                }

                const activeCardPlaceholder = activeCard?.querySelector('.illustration-placeholder');
                if (activeCardPlaceholder) {
                    activeCardPlaceholder.style.backgroundImage = 'url(assets/outro-bottom.png)';
                    activeCardPlaceholder.style.backgroundSize = 'cover';
                    activeCardPlaceholder.style.backgroundPosition = 'center top';
                    activeCardPlaceholder.style.backgroundRepeat = 'no-repeat';
                }

                renderTopContent(null);
                // Now we can safely render outro on activeCard since all questions are done
                renderCard(activeCard, questions.length);
                renderCard(nextCard, questions.length);

                // Update swipe hint for outro state
                updateSwipeHintForOutro();
                // Disable gesture zone for outro state (user interacts via swipe hint instead)
                const gestureZone = document.getElementById('gesture-zone');
                if (gestureZone) {
                    gestureZone.style.pointerEvents = 'none';
                }

                // Start confetti celebration!
                startConfetti();

                // Auto-scroll down after 3 seconds to reveal more content
                setTimeout(() => {
                    window.scrollTo({
                        top: 500,
                        behavior: 'smooth'
                    });
                }, 3000);
            } else if (currentQuestionIndex === questions.length - 1) {
                // We're on the LAST question - show it on activeCard
                // DO NOT prepare outro on nextCard yet - wait until user actually flips past Q3

                // CRITICAL: Verify cards are different
                if (activeCard === nextCard) {
                    console.error('FATAL: activeCard and nextCard are the same! This should never happen!');
                    return;
                }

                // Check if this question was already answered (back navigation case)
                const lastQWasAnswered = userAnswers[currentQuestionIndex];
                if (lastQWasAnswered) {
                    renderTopContentWithAnswerState(currentQuestionIndex);
                    hasAnsweredCurrentQuestion = true; // Mark as answered
                } else {
                    renderTopContent(questions[currentQuestionIndex]);
                }

                // CRITICAL: Check if activeCard already has outro (from when it was nextCard)
                const existingEmoji = activeCard.querySelector('.illustration-placeholder .emoji');
                if (existingEmoji) {
                    existingEmoji.remove();
                }

                // CRITICAL: Render Q3 on activeCard and FORCE it to stay
                const q3Data = questions[currentQuestionIndex];
                renderCard(activeCard, currentQuestionIndex);

                // Verify Q3 was rendered correctly and FORCE it to stay
                const verifyPlaceholder = activeCard.querySelector('.illustration-placeholder');
                const verifyEmojiAfter = activeCard.querySelector('.illustration-placeholder .emoji');
                const verifyTrivia = activeCard.querySelector('.trivia-text');

                if (verifyEmojiAfter) {
                    console.error(`✗ ERROR: activeCard still has emoji after render! Removing and re-rendering Q3...`);
                    activeCard.querySelector('.illustration-placeholder').innerHTML = '';
                    renderCard(activeCard, currentQuestionIndex);
                }

                // Verify illustration background image
                const bgImage = verifyPlaceholder?.style.backgroundImage || '';
                if (bgImage && bgImage.includes(q3Data.illustration)) {
                } else {
                    console.error(`✗ ERROR: activeCard illustration mismatch! Expected: ${q3Data.illustration}, Got: ${bgImage}`);
                    console.error('Re-rendering Q3...');
                    renderCard(activeCard, currentQuestionIndex);
                }

                // Verify trivia
                if (verifyTrivia && verifyTrivia.innerText === q3Data.trivia) {
                } else {
                    console.error(`✗ ERROR: activeCard trivia mismatch! Expected: "${q3Data.trivia}", Got: "${verifyTrivia?.innerText}"`);
                    console.error('Re-rendering Q3...');
                    renderCard(activeCard, currentQuestionIndex);
                }

                // Trigger entrance animations for the last question
                triggerCardEntranceAnimation(currentQuestionIndex);

                // DO NOT prepare outro on nextCard yet - we'll do it when user flips past Q3
                // This prevents nextCard from having outro when it becomes activeCard

                // IMPORTANT: Re-enable gesture zone LAST if question was already answered
                if (lastQWasAnswered) {
                    enableFlipInteraction(true);
                }
            } else {
                // Still have questions to show
                // Show next question in the static top half
                // Check if this question was already answered (back navigation case)
                const questionWasAnswered = userAnswers[currentQuestionIndex];
                if (questionWasAnswered) {
                    renderTopContentWithAnswerState(currentQuestionIndex);
                    hasAnsweredCurrentQuestion = true; // Mark as answered
                } else {
                    renderTopContent(questions[currentQuestionIndex]);
                }

                // Ensure stacked pages are visible (not on last question yet)
                if (notepad) {
                    notepad.classList.remove('hide-stacked-pages');
                }

                // ALWAYS re-render activeCard with the current question to ensure it's correct
                renderCard(activeCard, currentQuestionIndex);

                // Trigger entrance animations for the current card
                triggerCardEntranceAnimation(currentQuestionIndex);

                // Prepare the nextCard (the one now at the bottom) for the following flip
                if (currentQuestionIndex < questions.length - 1) {
                    // There is another question after this one; render it on nextCard
                    renderCard(nextCard, currentQuestionIndex + 1);
                } else {
                    // This is the last question; render the outro on nextCard ONLY
                    // DO NOT render outro on activeCard - it should show the last question!
                    renderCard(nextCard, questions.length);
                }

                // IMPORTANT: Re-enable gesture zone LAST if question was already answered
                // This ensures nothing else can disable it after this point
                if (questionWasAnswered) {
                    enableFlipInteraction(true);
                }
            }
        }
    });
}

// ========== SWIPE BACK FUNCTIONALITY ==========

// Render top content (question) with answer state highlighting
function renderTopContentWithAnswerState(index) {
    const qData = questions[index];
    const answer = userAnswers[index];

    if (!qData || !answer) return;

    // DO NOT call renderTopContent - it has animations
    // Instead, render content directly with full opacity

    // Update carousel indicator first
    updateCarouselIndicator();

    // Set question text directly with full opacity
    const questionEl = topContent.querySelector('.question-text');
    if (questionEl) {
        questionEl.innerHTML = qData.text;
        gsap.set(questionEl, { opacity: 1, y: 0 }); // Visible immediately, no animation
    }

    // Set options directly with full opacity and answer highlighting
    const optsContainer = topContent.querySelector('.options-container');
    if (optsContainer) {
        optsContainer.innerHTML = '';

        qData.options.forEach((opt, i) => {
            const btn = document.createElement('button');
            btn.classList.add('option-btn', 'py-4', 'px-4', 'rounded-full', 'text-base/5', 'font-bold');
            btn.innerText = opt;
            btn.disabled = true;
            btn.style.pointerEvents = 'none';

            // Mark user's wrong selection
            if (i === answer.selectedIndex && !answer.isCorrect) {
                btn.classList.add('wrong');
            }
            // Always show the correct answer
            if (i === qData.correctIndex) {
                btn.classList.add('correct');
            }

            // Set visible immediately
            gsap.set(btn, { opacity: 1, y: 0 });

            optsContainer.appendChild(btn);
        });
    }

    // Set background color immediately
    if (qData.backgroundColor) {
        tweenPageColor(qData.backgroundColor);
    }
    if (qData.foreroundColor && topContent) {
        gsap.set(topContent, { backgroundColor: qData.foreroundColor });
    }

    // Ensure carousel indicator is visible
    const indicator = topContent.querySelector('.carousel-indicator');
    if (indicator) {
        gsap.set(indicator, { opacity: 1 });
    }
}

// Render card (bottom half) with answered state including trivia
function renderCardWithAnswerState(cardElement, index) {
    const qData = questions[index];
    if (!qData) return;

    // Use the full renderCard function to get all illustrations and animations
    renderCard(cardElement, index);

    // An answered streak card shows its dominoes already fallen
    const streakStage = cardElement.querySelector('.streak-stage');
    if (streakStage) restStreak(streakStage);

    // Now ensure trivia is visible (since this is an answered question)
    const triviaTextEl = cardElement.querySelector('.trivia-text');
    if (triviaTextEl && qData.trivia) {
        setTriviaText(triviaTextEl, qData);
        triviaTextEl.style.opacity = '1';
        triviaTextEl.classList.remove('opacity-0');
    }

    // Special handling for Q1 (index 0): Show correct overlay state
    // If reveal animation was triggered, hide currency and show product
    // If not triggered, show currency and hide product
    if (index === 0 && qData.illustration === 'assets/illustration1.png') {
        const overlayContainer = cardElement.querySelector('#card1-overlay-container');
        const productContainer = cardElement.querySelector('#card1-product-container');

        if (card1RevealTriggered) {
            // Product was revealed - hide currency, show product
            if (overlayContainer) {
                overlayContainer.style.display = 'none';
                gsap.set(overlayContainer, { opacity: 0 });
            }
            if (productContainer) {
                gsap.set(productContainer, { opacity: 1 });
            }
        } else {
            // Currency is still showing - show currency, hide product
            if (overlayContainer) {
                overlayContainer.style.display = 'flex';
                gsap.set(overlayContainer, { opacity: 1, y: 0 });
            }
            if (productContainer) {
                gsap.set(productContainer, { opacity: 0 });
            }
        }
    }

    // Special handling for Calendar question: Show checkmark in revealed state
    // The checkmark uses clip-path animation, so we need to show it fully revealed
    if (qData.illustration === 'assets/illustration3.png') {
        const tick = cardElement.querySelector('#card4-tick');
        if (tick) {
            // Show checkmark fully revealed (no clip-path hiding)
            tick.style.clipPath = 'inset(0 0 0 0)';
            tick.classList.remove('animate-reveal');
            tick.classList.remove('fade-out');
            gsap.set(tick, { opacity: 1 });
        }
    }
}

// Flip page backward to show previous question
function flipPageBack() {
    // Don't flip back if already at first question, flipping, or in outro state
    if (isFlipping || currentQuestionIndex <= 0) {
        return;
    }

    // Stop any ongoing animations
    stopBottomHalfNudge();
    stopAutoFlipTimer();
    stopHandshakeAnimation();
    stopTickRevealAnimation();

    isFlipping = true;

    const prevIndex = currentQuestionIndex - 1;

    // ========== RENDER CONTENT BEFORE FLIP STARTS ==========
    // This ensures everything is visible when the page flips down

    // 1. Render the bottom card (which will be revealed) with full content
    renderCardWithAnswerState(nextCard, prevIndex);

    // 2. Force all animated elements to be visible immediately (skip animations)
    const triviaEl = nextCard.querySelector('.trivia-text');
    if (triviaEl) {
        gsap.set(triviaEl, { opacity: 1 });
    }
    const overlayContainers = nextCard.querySelectorAll('.card-overlay-container');
    overlayContainers.forEach(container => {
        gsap.set(container, { opacity: 1, y: 0 });
    });

    // 3. Render top content (question + options) BEFORE flip
    // Decrement index temporarily to render correct question and update carousel
    const tempIndex = currentQuestionIndex;
    currentQuestionIndex = prevIndex;

    renderTopContentWithAnswerState(prevIndex);

    // Update carousel indicator (needs currentQuestionIndex set correctly)
    updateCarouselIndicator();

    currentQuestionIndex = tempIndex; // Restore for now

    // 4. Force question text and options to be visible immediately
    const questionText = topContent.querySelector('.question-text');
    if (questionText) {
        gsap.set(questionText, { opacity: 1 });
    }
    const optionBtns = topContent.querySelectorAll('.option-btn');
    optionBtns.forEach(btn => {
        gsap.set(btn, { opacity: 1, y: 0 });
    });

    // 5. Force carousel indicator to be visible
    const carouselIndicator = topContent.querySelector('.carousel-indicator');
    if (carouselIndicator) {
        gsap.set(carouselIndicator, { opacity: 1 });
    }

    // Position nextCard above activeCard, already flipped (rotationX: 180)
    // It will flip DOWN to reveal its content
    gsap.set(nextCard, { rotationX: 180, zIndex: 100 });

    // Play page flip sound
    setTimeout(() => {
        pageFlipAudio.currentTime = 0;
        playFlipSound();
    }, 100);

    const overlay = nextCard.querySelector('.lighting-overlay');

    // Animate reverse flip (180 -> 0)
    gsap.to(nextCard, {
        duration: 0.6,
        rotationX: 0,
        ease: "power2.out",
        onUpdate: function () {
            const progress = this.progress();
            const opacity = Math.sin(progress * Math.PI) * 0.3;
            if (overlay) overlay.style.opacity = opacity;
        },
        onComplete: () => {
            isFlipping = false;

            // Swap card roles
            const temp = activeCard;
            activeCard = nextCard;
            nextCard = temp;

            // Update z-indices
            gsap.set(activeCard, { zIndex: 3 });
            gsap.set(nextCard, { rotationX: 0, zIndex: 2 });

            // Update index AFTER swap
            currentQuestionIndex--;

            // Since we're viewing a previously answered question, set the flag
            hasAnsweredCurrentQuestion = true;

            // Re-render the bottom card (nextCard) for forward navigation
            if (currentQuestionIndex < questions.length - 1) {
                renderCard(nextCard, currentQuestionIndex + 1);
            } else {
                renderCard(nextCard, questions.length); // outro
            }

            // Show swipe hint (user can only go forward from here)
            const swipeHint = document.getElementById('swipe-hint');
            if (swipeHint) {
                gsap.to(swipeHint, { opacity: 1, duration: 0.3 });
            }

            // Enable gesture zone for forward navigation
            enableFlipInteraction(false); // false = don't show hint again, already shown
        }
    });
}

// Enable swipe down gesture on top half for back navigation
function enableTopHalfSwipeBack() {
    if (!topContent) return;

    // Remove any existing handlers
    if (topContent._swipeBackTouchStart) {
        topContent.removeEventListener('touchstart', topContent._swipeBackTouchStart);
    }
    if (topContent._swipeBackTouchEnd) {
        topContent.removeEventListener('touchend', topContent._swipeBackTouchEnd);
    }

    let touchStartY = 0;

    const onTouchStart = (e) => {
        touchStartY = e.changedTouches[0].screenY;
    };

    const onTouchEnd = (e) => {
        const touchEndY = e.changedTouches[0].screenY;
        const swipeDistance = touchEndY - touchStartY; // Positive = swipe down

        // Only allow swipe back if:
        // 1. Swiped down more than threshold (50px)
        // 2. Not on first question
        // 3. Not currently flipping
        // 4. Previous question was answered (check userAnswers array)
        // 5. NOT in outro state (no going back from outro)
        const isOutroState = currentQuestionIndex >= questions.length;
        const prevQuestionAnswered = currentQuestionIndex > 0 && userAnswers[currentQuestionIndex - 1];
        if (swipeDistance > 50 && prevQuestionAnswered && !isFlipping && !isOutroState) {
            flipPageBack();
        }
    };

    // Store references for cleanup
    topContent._swipeBackTouchStart = onTouchStart;
    topContent._swipeBackTouchEnd = onTouchEnd;

    topContent.addEventListener('touchstart', onTouchStart, { passive: true });
    topContent.addEventListener('touchend', onTouchEnd, { passive: true });
}

// Function to update swipe hint for outro state
function updateSwipeHintForOutro() {
    const swipeHint = document.getElementById('swipe-hint');
    const gestureZone = document.getElementById('gesture-zone');

    if (!swipeHint) return;

    // Disable gesture zone for outro state
    if (gestureZone) {
        gestureZone.style.pointerEvents = 'none';
        // Remove any event handlers
        if (gestureZone._onClickHandler) {
            gestureZone.removeEventListener('click', gestureZone._onClickHandler);
            gestureZone._onClickHandler = null;
        }
        if (gestureZone._onTouchStartHandler) {
            gestureZone.removeEventListener('touchstart', gestureZone._onTouchStartHandler);
            gestureZone._onTouchStartHandler = null;
        }
        if (gestureZone._onTouchEndHandler) {
            gestureZone.removeEventListener('touchend', gestureZone._onTouchEndHandler);
            gestureZone._onTouchEndHandler = null;
        }
    }

    // Hide the swipe hint on outro state - replay button is now in navbar
    gsap.to(swipeHint, { opacity: 0, duration: 0.3 });
    swipeHint.style.pointerEvents = 'none';
}

// Function to reset swipe hint to default state
function resetSwipeHint() {
    const swipeHint = document.getElementById('swipe-hint');
    if (!swipeHint) return;

    const icon = swipeHint.querySelector('.material-symbols-rounded');
    const text = swipeHint.querySelector('span:last-of-type');

    if (icon) {
        icon.textContent = 'keyboard_double_arrow_up';
        // Restore bounce and margin for default state
        icon.classList.add('animate-bounce', 'mt-2');
    }
    if (text) {
        text.textContent = 'Swipe up for next';
    }

    // Remove outro click handler and reset pointer events
    if (swipeHint._outroClickHandler) {
        swipeHint.removeEventListener('click', swipeHint._outroClickHandler);
        swipeHint._outroClickHandler = null;
    }
    swipeHint.style.pointerEvents = 'none';
    swipeHint.style.cursor = 'default';
}

// Function to return to intro state
function returnToIntro() {
    openingTimeline?.kill();
    openingTimeline = null;
    introEntranceTimeline?.kill();
    clearTimeout(introResetTimer);
    isReturningToIntro = true;
    startBtn.disabled = true;
    gsap.killTweensOf([notepad, introCover, introContentBelow]);
    stage.classList.remove('opening');
    gsap.set(notepad, { x: -5.6, y: 0, scale: 1, rotation: -2, opacity: 1 });
    gsap.set(introContentBelow, { clearProps: 'position,top,left,width,height,margin,transform,pointerEvents' });

    // Reset body background to --blue-dark
    gsap.set(document.body, {
        backgroundColor: recapColor('#183862') // --blue-dark
    });
    document.body.style.backgroundColor = recapColor('#183862');

    // Hide the replay and share buttons
    [replayBtn, document.getElementById('share-btn')].filter(Boolean).forEach(btn => {
        btn.style.pointerEvents = 'none';
        gsap.to(btn, { opacity: 0, duration: 0.3, ease: "power2.out" });
    });

    // Reset topContent background image (clear outro-top.png)
    if (topContent) {
        topContent.style.backgroundImage = '';
        topContent.style.backgroundSize = '';
        topContent.style.backgroundPosition = '';
        topContent.style.backgroundRepeat = '';
        gsap.set(topContent, {
            backgroundImage: '',
            backgroundSize: '',
            backgroundPosition: '',
            backgroundRepeat: ''
        });
    }

    // Stop the bottom half nudge animation
    stopBottomHalfNudge();

    // Reset state variables
    currentQuestionIndex = 0;
    hasAnsweredCurrentQuestion = false;
    isFlipping = false;
    userAnswers = []; // Clear answer history
    card1RevealTriggered = false; // Reset reveal state

    // Stop confetti if still running
    stopConfetti();

    // Hide top-half and bottom-half
    gsap.to('.top-half', { opacity: 0, duration: 0.1 });
    gsap.to('.bottom-half', { opacity: 0, duration: 0.1 });

    // Remove expanded classes
    if (notepad) {
        notepad.classList.remove('expanded');
        notepad.classList.remove('hide-stacked-pages');
    }
    if (stage) {
        stage.classList.remove('expanded');
        stage.classList.remove('outro-scrollable');
        stage.style.overflow = '';
        stage.style.minHeight = '';
    }

    // Remove navbar outro background
    const topNav = document.querySelector('.top-nav');
    if (topNav) {
        topNav.classList.remove('outro-active');
    }

    // Hide landing page
    const landingPage = document.getElementById('landing-page');
    if (landingPage) {
        landingPage.classList.add('hidden');
        gsap.set(landingPage, { opacity: 0 });
    }

    // Hide landing scroll indicator
    const landingScrollIndicator = document.getElementById('landing-scroll-indicator');
    if (landingScrollIndicator) {
        gsap.set(landingScrollIndicator, { opacity: 0 });
    }

    // Reset body scroll
    document.body.style.overflow = '';
    document.body.style.overflowX = '';
    window.scrollTo(0, 0);

    // Clear card content
    clearCard(activeCard);
    clearCard(nextCard);

    // Reset card-back backgrounds (clear outro-top.png if present)
    const allCards = document.querySelectorAll('.bottom-half');
    allCards.forEach(card => {
        const cardBack = card.querySelector('.card-back');
        if (cardBack) {
            cardBack.style.backgroundImage = '';
            cardBack.style.backgroundSize = '';
            cardBack.style.backgroundPosition = '';
            cardBack.style.backgroundRepeat = '';
            cardBack.style.backgroundColor = '';
        }
        // Also reset illustration-placeholder backgrounds
        const illustrationPlaceholder = card.querySelector('.illustration-placeholder');
        if (illustrationPlaceholder) {
            illustrationPlaceholder.style.backgroundImage = '';
            illustrationPlaceholder.style.backgroundSize = '';
            illustrationPlaceholder.style.backgroundPosition = '';
            illustrationPlaceholder.style.backgroundRepeat = '';
        }
    });

    // Reset card positions and z-index
    gsap.set(activeCard, { rotationX: 0, zIndex: 3 });
    gsap.set(nextCard, { rotationX: 0, zIndex: 2 });

    // Reset activeCard and nextCard references
    activeCard = card1;
    nextCard = card2;

    // Disable gesture zone immediately and clean up handlers
    const gestureZone = document.getElementById('gesture-zone');
    if (gestureZone) {
        gestureZone.style.pointerEvents = 'none';
        // Clean up any event handlers
        if (gestureZone._onClickHandler) {
            gestureZone.removeEventListener('click', gestureZone._onClickHandler);
            gestureZone._onClickHandler = null;
        }
        if (gestureZone._onTouchStartHandler) {
            gestureZone.removeEventListener('touchstart', gestureZone._onTouchStartHandler);
            gestureZone._onTouchStartHandler = null;
        }
        if (gestureZone._onTouchEndHandler) {
            gestureZone.removeEventListener('touchend', gestureZone._onTouchEndHandler);
            gestureZone._onTouchEndHandler = null;
        }
    }

    // Hide validation overlay if visible
    if (validationOverlay) {
        gsap.set(validationOverlay, { autoAlpha: 0 });
    }

    // Complete reset before accepting another start.
    introResetTimer = setTimeout(() => {
        // Show intro cover
        if (introCover) {
            introCover.style.display = 'block';
            gsap.set(introCover, {
                rotationX: 0,
                opacity: 0,
                height: 320,
                top: 0,
                y: 0
            });
            if (coverFront) coverFront.style.visibility = '';
            gsap.to(introCover, { opacity: 1, duration: 0.1 });
        }

        // Show intro content below
        if (introContentBelow) {
            introContentBelow.style.display = 'flex';
            gsap.set(introContentBelow, { opacity: 0 });
            gsap.to(introContentBelow, { opacity: 1, duration: 0.1 });
        }

        // Hide brand logo
        const brandLogo = document.getElementById('brand-logo');
        if (brandLogo) {
            gsap.set(brandLogo, { opacity: 0 });
        }

        // Reset swipe hint
        resetSwipeHint();
        const swipeHint = document.getElementById('swipe-hint');
        if (swipeHint) {
            gsap.set(swipeHint, { opacity: 0 });
        }

        // Ensure start button is clickable
        if (startBtn) {
            startBtn.style.pointerEvents = 'auto';
            startBtn.disabled = false;
        }

        // Restart peep animation
        startPeepAnimation();

        // Reset topContent structure - ensure question-section exists with carousel indicator
        // Always restore the proper structure (in case outro template replaced it)
        if (topContent) {
            topContent.innerHTML = `
                <div class="question-section">
                    <!-- Auto-flip Progress Bar (Instagram story style) -->
                    <div id="autoflip-progress" class="autoflip-progress-container opacity-0">
                        <div class="autoflip-progress-bar"></div>
                    </div>
                    <!-- Carousel Indicator -->
                    <div class="carousel-indicator flex items-center justify-center mb-4 opacity-0">
                        <div class="carousel-dots flex items-center relative">
                            <!-- Dots will be dynamically generated -->
                        </div>
                    </div>
                    <h2 class="question-text text-center mb-5 opacity-0 text-xl/7 font-medium mt-5">Loading...</h2>
                    <div class="options-container flex flex-col gap-3"></div>
                </div>
            `;
        }

        // Clear and reset both cards completely - don't render anything yet
        clearCard(activeCard);
        clearCard(nextCard);

        // Reset card rotations and ensure they're in correct state
        gsap.set(activeCard, { rotationX: 0, zIndex: 3 });
        gsap.set(nextCard, { rotationX: 0, zIndex: 2 });

        // Prepare the hidden artwork for the next opening as well.
        renderCard(activeCard, 0);
        if (questions.length > 1) renderCard(nextCard, 1);
        isReturningToIntro = false;
        introResetTimer = null;

        // Ensure swipe hint is completely hidden until user answers a question
        const swipeHintEl = document.getElementById('swipe-hint');
        if (swipeHintEl) {
            gsap.set(swipeHintEl, { opacity: 0 });
            swipeHintEl.style.pointerEvents = 'none';
        }

        // Disable gesture zone until quiz starts
        const gestureZoneEl = document.getElementById('gesture-zone');
        if (gestureZoneEl) {
            gestureZoneEl.style.pointerEvents = 'none';
        }

    }, 100);
}

function enableFlipInteraction(showHint = true) {
    const swipeHint = document.getElementById('swipe-hint');
    const gestureZone = document.getElementById('gesture-zone');

    if (!swipeHint || !gestureZone) return;

    // Clean up any previous handlers to avoid duplicate behavior across quiz runs
    if (gestureZone._onClickHandler) {
        gestureZone.removeEventListener('click', gestureZone._onClickHandler);
    }
    if (gestureZone._onTouchStartHandler) {
        gestureZone.removeEventListener('touchstart', gestureZone._onTouchStartHandler);
    }
    if (gestureZone._onTouchEndHandler) {
        gestureZone.removeEventListener('touchend', gestureZone._onTouchEndHandler);
    }
    if (gestureZone._dragHandlers) {
        const [down, move, up] = gestureZone._dragHandlers;
        gestureZone.removeEventListener('pointerdown', down);
        gestureZone.removeEventListener('pointermove', move);
        gestureZone.removeEventListener('pointerup', up);
        gestureZone.removeEventListener('pointercancel', up);
        gestureZone._dragHandlers = null;
    }

    // Check if we're on outro state
    const isOutroState = currentQuestionIndex >= questions.length;

    // Only show hint and start nudge if showHint is true (after answering)
    if (showHint) {
        gsap.to(swipeHint, { opacity: 1, duration: 0.5 });

        // Start the bottom half nudge animation to encourage swiping
        if (!isOutroState) {
            startBottomHalfNudge();
        }

        // Start auto-flip timer (only after answering, not on initial question load)
        startAutoFlipTimer();
    }

    // Enable interaction on the zone only after trivia animation completes
    gestureZone.style.pointerEvents = 'auto';
    gestureZone.style.touchAction = 'none'; // the page follows the finger; the browser must not scroll

    // Click Handler - check outro state dynamically
    const onClick = () => {
        if (gestureZone._suppressClick) return; // the end of a drag, not a tap
        const inOutro = currentQuestionIndex >= questions.length;
        if (inOutro) {
            returnToIntro();
        } else {
            triggerFlip();
        }
    };

    // Drag: the page follows the finger. The angle is linear in how far the finger
    // has travelled (the grabbed point's full journey over the spine and down the
    // other side is 2 × its distance from the spine = 180°), so the page moves at
    // the same rate as the finger the whole way. Each move eases toward that angle
    // over ~0.14 s (gsap.quickTo), which irons out finger noise and uneven touch
    // events without feeling laggy. Letting go past ~60°, or with an upward flick,
    // finishes the turn from there; otherwise the page settles back flat.
    let drag = null;
    const shadeFor = angle => Math.sin(Math.max(0, angle) / 180 * Math.PI) * 0.3;
    const cardAngle = y => Math.max(0, Math.min(175, drag.base + (drag.y0 - y) / (2 * drag.reach) * 180));
    const onPointerDown = (e) => {
        if (isFlipping || e.button > 0 || currentQuestionIndex >= questions.length) return;
        const r = activeCard.getBoundingClientRect();
        drag = { id: e.pointerId, y0: e.clientY, t0: e.timeStamp, last: e.clientY, lastT: e.timeStamp, vy: 0, moved: false,
            reach: Math.max(e.clientY - r.top, r.height * 0.6), base: 0, answered: !!(hasAnsweredCurrentQuestion || userAnswers[currentQuestionIndex]) };
        bottomHalfNudgeTimeline?.pause(); // hold the hop still under the finger
    };
    const onPointerMove = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (isFlipping && !drag.moved) { drag = null; return; } // the page already started turning by itself
        const dy = drag.y0 - e.clientY;
        if (!drag.moved && Math.abs(dy) < 8) return;
        if (!drag.moved) {
            drag.moved = true;
            if (!drag.answered) return;
            gestureZone.setPointerCapture?.(e.pointerId);
            // Take the page from wherever the hop left it, without snapping it flat.
            drag.base = Number(gsap.getProperty(activeCard, 'rotationX')) || 0;
            bottomHalfNudgeTimeline?.kill();
            bottomHalfNudgeTimeline = null;
            stopAutoFlipTimer();
            gsap.killTweensOf(activeCard);
            gsap.set(activeCard, { zIndex: 100 });
            const card = activeCard, overlay = card.querySelector('.lighting-overlay');
            drag.follow = gsap.quickTo(card, 'rotationX', {
                duration: 0.14, ease: 'power2.out',
                onUpdate: () => { if (overlay) overlay.style.opacity = shadeFor(Number(gsap.getProperty(card, 'rotationX')) || 0); }
            });
            drag.y0 = e.clientY; // start from where the drag was recognised, so the page doesn't jump
        }
        if (!drag.answered) return;
        const dt = Math.max(1, e.timeStamp - drag.lastT);
        drag.vy = 0.7 * drag.vy + 0.3 * ((drag.last - e.clientY) / dt); // px/ms, positive = upward
        drag.last = e.clientY; drag.lastT = e.timeStamp;
        drag.target = cardAngle(e.clientY);
        drag.follow(drag.target);
    };
    const onPointerUp = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag; drag = null;
        if (!d.moved) { bottomHalfNudgeTimeline?.resume(); return; } // a plain tap: the click handler turns the page
        gestureZone._suppressClick = true;
        setTimeout(() => { gestureZone._suppressClick = false; }, 350);
        if (!d.answered) { if (d.y0 - e.clientY > 30) vibrateQuestionSection(); return; }
        gsap.killTweensOf(activeCard, 'rotationX'); // stop following; take over from the current angle
        const angle = Number(gsap.getProperty(activeCard, 'rotationX')) || 0;
        if (Math.max(angle, d.target || 0) > 60 || (d.vy > 0.4 && angle > 8)) {
            triggerFlip(angle);
        } else {
            // Drop back onto the stack, then invite again with a fresh countdown.
            const overlay = activeCard.querySelector('.lighting-overlay');
            gsap.to(activeCard, {
                rotationX: 0, duration: 0.24 + angle / 180 * 0.5, ease: 'power3.out', // no overshoot below flat
                onUpdate: () => { if (overlay) overlay.style.opacity = shadeFor(Number(gsap.getProperty(activeCard, 'rotationX')) || 0); },
                onComplete: () => {
                    gsap.set(activeCard, { zIndex: 3 });
                    if (overlay) overlay.style.opacity = 0;
                    if (!isFlipping && currentQuestionIndex < questions.length) { startBottomHalfNudge(); startAutoFlipTimer(); }
                }
            });
        }
    };

    // Trigger Flip and Cleanup
    const triggerFlip = (fromAngle = 0) => {
        const inOutro = currentQuestionIndex >= questions.length;

        // Check if user has answered the current question
        // Either via hasAnsweredCurrentQuestion flag OR via userAnswers array (for back navigation case)
        const currentQuestionAnswered = hasAnsweredCurrentQuestion || userAnswers[currentQuestionIndex];
        if (!currentQuestionAnswered && !inOutro) {
            // User tried to swipe without answering - show vibration animation
            vibrateQuestionSection();
            return; // Don't proceed with flip
        }

        // Stop the nudge animation when user starts to flip
        stopBottomHalfNudge();

        // Stop auto-flip timer since user is manually flipping
        stopAutoFlipTimer();

        gestureZone.removeEventListener('click', onClick);
        gestureZone.removeEventListener('pointerdown', onPointerDown);
        gestureZone.removeEventListener('pointermove', onPointerMove);
        gestureZone.removeEventListener('pointerup', onPointerUp);
        gestureZone.removeEventListener('pointercancel', onPointerUp);
        gestureZone._dragHandlers = null;

        // Disable interaction immediately
        gestureZone.style.pointerEvents = 'none';

        // Hide hint instantly and start flip immediately - no delay
        gsap.set(swipeHint, { opacity: 0 });
        flipPage(fromAngle); // Start flip immediately (from the dragged angle, if any)
    };

    // Store handlers on the element so we can clean them up next time
    gestureZone._onClickHandler = onClick;
    gestureZone._onTouchStartHandler = null;
    gestureZone._onTouchEndHandler = null;
    gestureZone._dragHandlers = [onPointerDown, onPointerMove, onPointerUp];

    gestureZone.addEventListener('click', onClick);
    gestureZone.addEventListener('pointerdown', onPointerDown);
    gestureZone.addEventListener('pointermove', onPointerMove);
    gestureZone.addEventListener('pointerup', onPointerUp);
    gestureZone.addEventListener('pointercancel', onPointerUp);
}

// ========== CONFETTI ANIMATION ==========
let confettiInterval = null;
let confettiContainer = null;

// Create confetti celebration for outro
function startConfetti() {
    if (reducedMotion || document.hidden) return;
    // Create container if it doesn't exist
    if (!confettiContainer) {
        confettiContainer = document.createElement('div');
        confettiContainer.id = 'confetti-container';
        confettiContainer.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            z-index: 9999;
            overflow: hidden;
        `;
        document.body.appendChild(confettiContainer);
    }

    // Clear any existing confetti
    confettiContainer.innerHTML = '';

    // Confetti colors (festive palette)
    const colors = ['#FFD700', '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD', '#98D8C8'];
    const shapes = ['square', 'rectangle', 'circle'];

    // Initial burst of confetti
    for (let i = 0; i < 80; i++) {
        setTimeout(() => createConfettiPiece(colors, shapes), i * 15);
    }

    // Continue slower stream of confetti
    confettiInterval = setInterval(() => {
        for (let i = 0; i < 3; i++) {
            createConfettiPiece(colors, shapes);
        }
    }, 200);

    // Stop after 2.5 seconds
    setTimeout(() => stopConfetti(), 2000);
}

function createConfettiPiece(colors, shapes) {
    if (!confettiContainer) return;

    const piece = document.createElement('div');
    const color = colors[Math.floor(Math.random() * colors.length)];
    const shape = shapes[Math.floor(Math.random() * shapes.length)];

    // Random starting position (spread across top)
    const startX = Math.random() * 100;
    const startY = -5;

    // Random sizes
    const width = Math.random() * 6 + 4;
    const height = shape === 'rectangle' ? width * 2 : width;

    // Random movement values
    const driftX = (Math.random() - 0.5) * 200; // Horizontal drift
    const fallDuration = Math.random() * 2 + 2.5; // 2.5-4.5 seconds
    const rotateDegrees = Math.random() * 720 - 360; // -360 to 360 degrees

    // Pixel-fi: hard square bits that turn in quarter steps and fall in steps.
    const pixelBits = RecapTheme.id === 'pixel';
    piece.style.cssText = `
        position: absolute;
        left: ${startX}%;
        top: ${startY}%;
        width: ${width}px;
        height: ${height}px;
        background: ${color};
        border-radius: ${pixelBits ? '0' : shape === 'circle' ? '50%' : '2px'};
        opacity: 1;
        pointer-events: none;
    `;

    confettiContainer.appendChild(piece);

    // Animate with GSAP
    if (pixelBits) {
        const side = [6, 8, 10][Math.floor(Math.random() * 3)];
        piece.style.width = `${side}px`;
        piece.style.height = `${side}px`;
        piece.style.background = ['#CDF34B', '#FF7AD0', '#7FE6FF', '#FFE45C', '#A98BFF', '#FFFFFF'][Math.floor(Math.random() * 6)];
    }
    gsap.to(piece, {
        y: window.innerHeight + 50,
        x: driftX,
        rotation: pixelBits ? Math.round(rotateDegrees / 90) * 90 : rotateDegrees,
        opacity: 0,
        duration: fallDuration,
        ease: pixelBits ? `steps(${Math.round(fallDuration * 12)})` : "power1.in",
        onComplete: () => piece.remove()
    });
}

function stopConfetti() {
    if (confettiInterval) {
        clearInterval(confettiInterval);
        confettiInterval = null;
    }
    // Let existing pieces finish falling, then remove container
    setTimeout(() => {
        if (confettiContainer) {
            confettiContainer.innerHTML = '';
        }
    }, 3000);
}

// Snowfall Animation
function initSnowfall() {
    if (reducedMotion || document.hidden) return;
    const snowfallContainer = document.getElementById('snowfall-container');
    if (!snowfallContainer) return;
    if (snowfallContainer.childElementCount) return;
    if (RecapTheme.ambient(snowfallContainer)) return;

    const snowflakes = ['❄', '❅', '❆', '•', '∘'];
    const numberOfSnowflakes = 30; // Subtle amount

    for (let i = 0; i < numberOfSnowflakes; i++) {
        const snowflake = document.createElement('div');
        snowflake.className = 'snowflake';
        snowflake.textContent = snowflakes[Math.floor(Math.random() * snowflakes.length)];

        // Randomize properties
        const startPositionX = Math.random() * 100; // Random horizontal position (0-100%)
        const size = Math.random() * 0.6 + 0.6; // Size between 0.4rem and 1rem
        const duration = Math.random() * 8 + 6; // Duration between 6-14 seconds
        const delay = Math.random() * 10; // Delay between 0-10 seconds
        const opacity = Math.random() * 0.4 + 0.2; // Opacity between 0.2-0.6

        snowflake.style.left = `${startPositionX}%`;
        snowflake.style.fontSize = `${size}rem`;
        snowflake.style.animationDuration = `${duration}s`;
        snowflake.style.animationDelay = `${delay}s`;
        snowflake.style.setProperty('--snow-opacity', opacity); // Use CSS variable for animation

        snowfallContainer.appendChild(snowflake);
    }
}

// Hide snowfall when quiz starts
function hideSnowfall() {
    const snowfallContainer = document.getElementById('snowfall-container');
    if (snowfallContainer) {
        gsap.to(snowfallContainer, {
            opacity: 0,
            duration: 1,
            ease: "power2.out",
            onComplete: () => {
                snowfallContainer.style.display = 'none';
            }
        });
    }
}

// ========== SHARE FUNCTIONALITY ==========

const shareBtn = document.getElementById('share-btn');

// Check if we're in question state (not intro/outro)
function isInQuestionState() {
    const introCover = document.querySelector('.intro-cover');
    // If intro cover is visible, we're in intro state
    if (introCover && introCover.style.display !== 'none') {
        return false;
    }
    // If we've passed all questions, we're in outro state
    if (currentQuestionIndex >= questions.length) {
        return false;
    }
    return true;
}

// Check if we're in outro state (after all questions)
function isInOutroState() {
    return currentQuestionIndex >= questions.length;
}

// Generate share image for question-specific share
async function generateQuestionShareImage() {
    const question = questions[currentQuestionIndex];
    if (!question) return null;

    const template = document.getElementById('share-template-question');
    if (!template) return null;

    // Update template with question data
    const bgImage = template.querySelector('#share-bg-image');
    const dataValue = template.querySelector('#share-data-value');
    const dataLabel = template.querySelector('#share-data-label');
    const triviaText = template.querySelector('#share-trivia');
    const containerBg = template.querySelector('#share-container-bg');
    const productImage = template.querySelector('#share-product-image');

    // Use shareIllustration if available (for cards 2-6), otherwise use illustration (for card 1)
    if (bgImage) bgImage.src = question.shareIllustration || question.illustration;
    if (dataValue) dataValue.textContent = question.shareValue || question.options[question.correctIndex];
    if (dataLabel) dataLabel.textContent = question.shareLabel || '';
    if (triviaText) triviaText.textContent = question.shareTrivia || question.trivia; // Use shareTrivia for third-person

    // Long names: the value and its label each stay on one line (smaller type, then "…"),
    // and the line under them stays within two lines, so nothing runs into the picture.
    const fitLine = (el, max, min, spacingEm = 0) => {
        if (!el) return;
        const style = getComputedStyle(el);
        const shown = style.textTransform === 'uppercase' ? el.textContent.toUpperCase() : el.textContent;
        const font = size => `${style.fontWeight} ${size}px ${style.fontFamily}`;
        let size = max;
        while (size > min && textWidth(shown, font(size), spacingEm * size) > 304) size -= 1;
        el.style.fontSize = `${size}px`;
        el.style.whiteSpace = 'nowrap';
        const clipped = clipText(shown, font(size), 304, spacingEm * size);
        if (clipped !== shown) el.textContent = clipped;
    };
    fitLine(dataValue, 32, 20);
    fitLine(dataLabel, 14.4, 10, 0.08);
    if (triviaText) {
        let size = 17.6;
        triviaText.style.fontSize = `${size}px`;
        while (size > 13 && triviaText.offsetHeight > size * 1.4 * 2 + 2) {
            size -= 0.8;
            triviaText.style.fontSize = `${size}px`;
        }
    }

    // Show product/vehicle image for Card 1 (if shareProductImage exists)
    if (productImage) {
        if (question.shareProductImage) {
            productImage.src = question.shareProductImage;
            productImage.style.display = 'block';
        } else {
            productImage.style.display = 'none';
        }
    }

    // Set the foreground color as background
    if (containerBg && question.foreroundColor) {
        containerBg.style.backgroundColor = question.foreroundColor;
    }

    // Set all text colors to backgroundColor value
    const textColor = question.backgroundColor || '#183862';
    if (dataValue) dataValue.style.color = textColor;
    if (dataLabel) dataLabel.style.color = textColor;
    if (triviaText) triviaText.style.color = textColor;

    // Position template for html2canvas rendering (stays off-screen but renderable)
    // Using a position that allows html2canvas to capture it without showing on viewport
    template.style.position = 'fixed';
    template.style.left = '0';
    template.style.top = '0';
    template.style.opacity = '0';
    template.style.pointerEvents = 'none';
    template.style.zIndex = '-1';

    // Wait for image to load
    await new Promise(resolve => {
        if (bgImage.complete) {
            resolve();
        } else {
            bgImage.onload = resolve;
            bgImage.onerror = resolve;
        }
    });

    // Wait a bit for rendering
    await new Promise(resolve => setTimeout(resolve, 50));

    try {
        const canvas = await html2canvas(template.querySelector('.share-container'), {
            useCORS: true,
            allowTaint: true,
            scale: 2,
            backgroundColor: null,
            logging: false,
            onclone: (clonedDoc) => {
                // Make the cloned element visible for rendering
                const clonedTemplate = clonedDoc.getElementById('share-template-question');
                if (clonedTemplate) {
                    clonedTemplate.style.opacity = '1';
                }
            }
        });

        // Reset template position
        template.style.position = 'absolute';
        template.style.left = '-9999px';
        template.style.opacity = '';
        template.style.zIndex = '';

        return canvas;
    } catch (error) {
        console.error('Error generating share image:', error);
        template.style.position = 'absolute';
        template.style.left = '-9999px';
        template.style.opacity = '';
        template.style.zIndex = '';
        return null;
    }
}

// Generate outro share image with payment personality
// Pixel-fi share card: the whole answers bento on one 360x640 card, drawn straight
// onto a canvas (html2canvas mis-places tight text metrics), so every pixel is exact.
const SUMMARY_TILE_COLORS = { cash: '#CDF34B', bag: '#FFFFFF', heart: '#FFD6EC', calendar: '#CDEFFF', cup: '#FFEDA6', bolt: '#FFFFFF' };

async function generateSummaryShareImage() {
    const W = 360, H = 640, S = 2, INK = '#1B0F4A';
    const canvas = document.createElement('canvas');
    canvas.width = W * S; canvas.height = H * S;
    const ctx = canvas.getContext('2d');
    ctx.scale(S, S);
    const font = (weight, size) => `${weight} ${size}px Inter, sans-serif`;
    await document.fonts.load(font(800, 20));
    await document.fonts.load(font(700, 12));

    // Dark stage with the pale-lilac page on it, like the flow itself.
    const sky = ['#1E1458', '#21165E', '#241864', '#271A6A', '#2A1C70', '#2D1E75', '#30207A', '#33227F', '#362484', '#392688'];
    sky.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, i * H / 10, W, H / 10 + 1); });
    const paper = ['#F8F4FF', '#F4EEFF', '#F0E8FF', '#ECE2FF', '#E8DDFF', '#E4D7FF', '#E0D2FF', '#DDCDFF'];
    const PX = 10, PY = 84, PW = W - PX * 2, PH = H - PY - 42;
    ctx.fillStyle = '#A98BFF'; ctx.fillRect(PX + 8, PY + PH, PW - 16, 6);
    paper.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(PX, PY + i * PH / paper.length, PW, PH / paper.length + 1); });
    // Stepped pixel corners.
    ctx.fillStyle = sky[1];
    [[0, 0, 8, 4], [0, 4, 4, 4], [PW - 8, 0, 8, 4], [PW - 4, 4, 4, 4]].forEach(([x, y, w, h]) => ctx.fillRect(PX + x, PY + y, w, h));
    ctx.fillStyle = sky[9];
    [[0, PH - 4, 8, 4], [0, PH - 8, 4, 4], [PW - 8, PH - 4, 8, 4], [PW - 4, PH - 8, 4, 4]].forEach(([x, y, w, h]) => ctx.fillRect(PX + x, PY + y, w, h + 6));

    // Pixel wordmark.
    const mark = new Image();
    mark.src = RecapTheme.asset('wordmark.svg');
    await new Promise(resolve => { mark.onload = mark.onerror = resolve; });
    if (mark.naturalWidth) {
        const mh = 40, mw = mark.naturalWidth * mh / mark.naturalHeight;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(mark, (W - mw) / 2, 30, mw, mh);
    }

    // Older webviews have no canvas letterSpacing or roundRect, so spaced text is
    // drawn one character at a time and rounded boxes are built from arcs.
    const canSpace = 'letterSpacing' in ctx;
    const spacedWidth = (str, spacing) => [...str].reduce((w, ch) => w + ctx.measureText(ch).width + spacing, 0);
    const text = (str, x, y, { weight = 800, size = 14, color = INK, align = 'left', spacing = 0 } = {}) => {
        ctx.font = font(weight, size);
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = color;
        if (spacing && !canSpace) {
            ctx.textAlign = 'left';
            const width = spacedWidth(str, spacing);
            let cx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
            for (const ch of str) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + spacing; }
            return;
        }
        if (canSpace) ctx.letterSpacing = `${spacing}px`;
        ctx.textAlign = align;
        ctx.fillText(str, x, y);
        if (canSpace) ctx.letterSpacing = '0px';
    };
    const measure = (str, weight, size) => { ctx.font = font(weight, size); return ctx.measureText(str).width; };
    const roundRect = (x, y, w, h, r) => {
        if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    };

    text('EVERY ANSWER, ALL CORRECT', W / 2, 112, { size: 10.5, color: 'rgba(27,15,74,.55)', align: 'center', spacing: 1 });

    // Title with the lime "rewound" pill.
    // A long first name gets smaller type (down to 16px), then "…", so the line stays on the page.
    const word = 'rewound', titleRoom = PW - 28;
    const titleWidth = (lead, size) => measure(lead, 800, size) + measure(word, 800, size) + size * 0.6;
    let titleSize = 24;
    let lead = `${userFirstName ? `${userFirstName}'s` : 'Your'} 2026, `;
    while (titleSize > 16 && titleWidth(lead, titleSize) > titleRoom) titleSize -= 1;
    for (let name = [...(userFirstName || '')]; name.length > 1 && titleWidth(lead, titleSize) > titleRoom;) {
        name.pop();
        lead = `${name.join('')}…'s 2026, `;
    }
    const k = titleSize / 24;
    const leadW = measure(lead, 800, titleSize), wordW = measure(word, 800, titleSize);
    const pillPadX = 7 * k, total = leadW + wordW + pillPadX * 2;
    let tx = (W - total) / 2;
    const ty = 144;
    text(lead, tx, ty, { size: titleSize });
    const px0 = tx + leadW;
    ctx.fillStyle = '#A6D61F';
    ctx.beginPath(); roundRect(px0, ty - 22 * k + 2, wordW + pillPadX * 2, 30 * k, 8 * k); ctx.fill();
    ctx.fillStyle = '#CDF34B';
    ctx.beginPath(); roundRect(px0, ty - 22 * k, wordW + pillPadX * 2, 30 * k, 8 * k); ctx.fill();
    text(word, px0 + pillPadX, ty, { size: titleSize });

    // Bento.
    const tiles = summaryTiles();
    const pad = 22, gap = 9, colW = (W - pad * 2 - gap) / 2;
    const drawIcon = (name, x, y, size) => {
        const rows = SUMMARY_ICONS[name] || SUMMARY_ICONS.cash, cell = size / 9;
        rows.forEach((row, ry) => [...row].forEach((c, rx) => {
            if (c === '.') return;
            ctx.fillStyle = SUMMARY_PALETTE[c];
            ctx.fillRect(Math.round(x + rx * cell), Math.round(y + ry * cell), Math.ceil(cell), Math.ceil(cell));
        }));
    };
    const drawTile = (t, x, y, w, h, hero) => {
        ctx.fillStyle = INK;
        ctx.beginPath(); roundRect(x, y + 3, w, h, 12); ctx.fill();
        ctx.fillStyle = SUMMARY_TILE_COLORS[t.icon] || '#F3EEFF';
        ctx.beginPath(); roundRect(x, y, w, h, 12); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = INK;
        ctx.beginPath(); roundRect(x + 1, y + 1, w - 2, h - 2, 11); ctx.stroke();
        text(t.label.toUpperCase(), x + 13, y + 22, { size: 9.5, color: 'rgba(27,15,74,.62)', spacing: 1 });
        let size = hero ? 46 : 28;
        const iconGap = size * 0.2, room = w - 26;
        while (size > 14 && size * 0.82 + iconGap + measure(t.value, 800, size) > room) size -= 1;
        const iconSize = Math.round(size * (hero ? 0.68 : 0.82));
        const baseline = y + (hero ? 76 : h - 18);
        drawIcon(t.icon, x + 13, baseline - size * 0.72 + (size * 0.72 - iconSize) / 2, iconSize);
        const value = clipText(t.value, font(800, size), room - iconSize - iconGap, 0, ctx);
        text(value, x + 13 + iconSize + iconGap, baseline, { size, spacing: -size * 0.03 });
        if (t.note) text(clipText(t.note, font(700, 12), room, 0, ctx), x + 13, y + h - 15, { weight: 700, size: 12, color: 'rgba(27,15,74,.72)' });
    };
    let y = 168;
    if (tiles.length) { drawTile(tiles[0], pad, y, W - pad * 2, 114, true); y += 114 + gap + 3; }
    const rest = tiles.slice(1);
    for (let i = 0; i < rest.length; i += 2) {
        if (i === rest.length - 1) {
            drawTile(rest[i], pad, y, W - pad * 2, 80, false);
        } else {
            drawTile(rest[i], pad, y, colW, 80, false);
            drawTile(rest[i + 1], pad + colW + gap, y, colW, 80, false);
        }
        y += 80 + gap + 3;
    }

    text('REWIND YOUR OWN YEAR ON PAYZAPP', W / 2, H - 16, { size: 10.5, color: 'rgba(255,255,255,.8)', align: 'center', spacing: 1 });
    return canvas;
}

async function generateOutroShareImage() {
    if (RecapTheme.summary) return generateSummaryShareImage();
    const template = document.getElementById('share-template-question');
    if (!template) return null;

    // Update template with outro/personality data
    const bgImage = template.querySelector('#share-bg-image');
    const dataValue = template.querySelector('#share-data-value');
    const dataLabel = template.querySelector('#share-data-label');
    const triviaText = template.querySelector('#share-trivia');
    const containerBg = template.querySelector('#share-container-bg');
    const productImage = template.querySelector('#share-product-image');

    // Set personality data - use background image instead of product overlay
    if (bgImage) bgImage.src = 'assets/share-illustration-final.png';
    if (dataValue) dataValue.textContent = userPersonality?.title || 'Digital Nomad';
    if (dataLabel) dataLabel.textContent = 'PAYMENT PERSONALITY';
    if (triviaText) {
        triviaText.textContent = userPersonality?.message || 'You\'ve kept PayZapp busy & your life easy.';
        triviaText.style.display = 'block';
    }

    // Hide the product image overlay for outro (using bg image instead)
    if (productImage) {
        productImage.style.display = 'none';
    }

    // Set outro colors (warm cream theme)
    if (containerBg) {
        containerBg.style.backgroundColor = '#FCEAB0';
    }

    // Set text colors
    const textColor = '#2E2419';
    if (dataValue) dataValue.style.color = textColor;
    if (dataLabel) dataLabel.style.color = textColor;
    if (triviaText) triviaText.style.color = textColor;

    // Position template for html2canvas rendering
    template.style.position = 'fixed';
    template.style.left = '0';
    template.style.top = '0';
    template.style.opacity = '0';
    template.style.pointerEvents = 'none';
    template.style.zIndex = '-1';

    // Wait a bit for rendering
    await new Promise(resolve => setTimeout(resolve, 50));

    try {
        const canvas = await html2canvas(template.querySelector('#share-container-bg'), {
            useCORS: true,
            allowTaint: true,
            scale: 2,
            backgroundColor: '#FCEAB0',
            logging: false,
            onclone: (clonedDoc) => {
                const clonedTemplate = clonedDoc.getElementById('share-template-question');
                if (clonedTemplate) {
                    clonedTemplate.style.opacity = '1';
                }
            }
        });

        // Reset template position and styles
        template.style.position = 'absolute';
        template.style.left = '-9999px';
        template.style.opacity = '';
        template.style.zIndex = '';

        // Reset product image for next question share
        if (productImage) {
            productImage.style.display = 'none';
            productImage.style.height = '100%'; // Reset to original
        }

        return canvas;
    } catch (error) {
        console.error('Error generating outro share image:', error);
        template.style.position = 'absolute';
        template.style.left = '-9999px';
        template.style.opacity = '';
        template.style.zIndex = '';
        if (productImage) {
            productImage.style.display = 'none';
            productImage.style.height = '100%';
        }
        return null;
    }
}

// Generate generic share image for intro/outro
async function generateGenericShareImage() {
    const template = document.getElementById('share-template-generic');
    if (!template) return null;

    // Position template for html2canvas rendering (stays invisible but renderable)
    template.style.position = 'fixed';
    template.style.left = '0';
    template.style.top = '0';
    template.style.opacity = '0';
    template.style.pointerEvents = 'none';
    template.style.zIndex = '-1';

    // Wait a bit for rendering
    await new Promise(resolve => setTimeout(resolve, 50));

    try {
        const canvas = await html2canvas(template.querySelector('.share-container'), {
            useCORS: true,
            allowTaint: true,
            scale: 2,
            backgroundColor: recapColor('#183862'),
            logging: false,
            onclone: (clonedDoc) => {
                // Make the cloned element visible for rendering
                const clonedTemplate = clonedDoc.getElementById('share-template-generic');
                if (clonedTemplate) {
                    clonedTemplate.style.opacity = '1';
                }
            }
        });

        // Reset template position
        template.style.position = 'absolute';
        template.style.left = '-9999px';
        template.style.opacity = '';
        template.style.zIndex = '';

        return canvas;
    } catch (error) {
        console.error('Error generating share image:', error);
        template.style.position = 'absolute';
        template.style.left = '-9999px';
        template.style.opacity = '';
        template.style.zIndex = '';
        return null;
    }
}

// PayZapp download link and CTA
const PAYZAPP_DOWNLOAD_LINK = "https://cs.payzapp.hdfcbank.com/download-payzapp/android-ios/";
const PAYZAPP_DOWNLOAD_CTA = "\n\nGet PayZapp — HDFC Bank's super app for payments, rewards & more! Download now:";

// Get share message based on state
function getShareMessage() {
    let baseMessage = "";

    if (isInQuestionState()) {
        const question = questions[currentQuestionIndex];
        baseMessage = question?.shareMessage || "Check out this 2026 PayZapp Recap!";
    } else if (isInOutroState()) {
        const personalityTitle = userPersonality?.title || 'Digital Nomad';
        baseMessage = RecapTheme.summary
            ? `${userFirstName || 'My'}${userFirstName ? "'s" : ''} 2026 on PayZapp, rewound: every answer, all correct!`
            : `${userFirstName}'s payment personality is "${personalityTitle}"!`;
    } else {
        baseMessage = "Where did your money go in 2026? Check out your PayZapp story!";
    }

    // Append download CTA and link
    return `${baseMessage}${PAYZAPP_DOWNLOAD_CTA}\n${PAYZAPP_DOWNLOAD_LINK}`;
}

// Handle share action
async function handleShare(event) {
    const shareIcon = shareBtn?.querySelector('.material-symbols-rounded');

    // Check if clicked from outro share button
    const clickedButton = event?.target?.closest('.outro-share-btn');
    const outroShareText = clickedButton?.querySelector('.outro-share-text');
    const outroShareLoader = clickedButton?.querySelector('.outro-share-loader');

    // Show loading state on navbar share icon
    if (shareBtn && shareIcon) {
        shareIcon.textContent = 'progress_activity';
        shareIcon.classList.add('animate-spin');
        shareBtn.style.pointerEvents = 'none';
    }

    // Show loading state on outro share button (if clicked from there)
    if (clickedButton && outroShareText && outroShareLoader) {
        outroShareText.textContent = '';
        outroShareLoader.classList.remove('hidden');
        clickedButton.style.pointerEvents = 'none';
    }

    // Set timeout to revert after 5 seconds
    const revertTimeout = setTimeout(() => {
        // Revert navbar icon
        if (shareBtn && shareIcon) {
            shareIcon.textContent = 'share';
            shareIcon.classList.remove('animate-spin');
            shareBtn.style.pointerEvents = isInOutroState() ? 'auto' : 'none';
        }
        // Revert outro button
        if (clickedButton && outroShareText && outroShareLoader) {
            outroShareText.textContent = 'Share with Friends';
            outroShareLoader.classList.add('hidden');
            clickedButton.style.pointerEvents = '';
        }
    }, 5000);

    try {
        // Generate appropriate image
        let canvas;
        if (isInQuestionState()) {
            canvas = await generateQuestionShareImage();
        } else if (isInOutroState()) {
            canvas = await generateOutroShareImage();
        } else {
            canvas = await generateGenericShareImage();
        }

        if (!canvas) {
            throw new Error('Failed to generate share image');
        }

        showRecapDialog('Your share card', 'Preview created with sample activity. Nothing has been sent.', canvas.toDataURL('image/png'));
    } catch (error) {
        if (error.name !== 'AbortError') {
            showRecapDialog('Preview unavailable', 'Please try again once the artwork has loaded.');
        }
    }
}

// Initialize share button
if (shareBtn) {
    shareBtn.addEventListener('click', handleShare);
}

// Initialize outro share button
const outroShareBtn = document.querySelector('.outro-share-btn');
if (outroShareBtn) {
    outroShareBtn.addEventListener('click', handleShare);
}

// Start the app after preloading assets (minimum 1.6s display time)
const minDisplayTime = new Promise(resolve => setTimeout(resolve, 1600));

const goBack = () => {
    if (window.parent !== window) window.parent.postMessage({ type: 'recap:home' }, window.location.origin);
    else window.location.href = '../../index.html';
};
const openDeepLink = () => showRecapDialog('Explore PayZapp', 'This is a design preview. This action would open the relevant screen in the PayZapp app.');
// "Share your Account" card on the last page. The PayZapp app build fills this in (payzapp-app/recap-2026/build.mjs).
const UPI_CIRCLE_DEEPLINK = '';

// Start rotating loader messages immediately
startLoaderMessages();

Promise.all([preloadAssets(), document.fonts.ready, minDisplayTime, RecapTheme.ready]).then(async () => {
    try {
        await init();
        hidePreloader();
        initSnowfall();
        animateIntroElements();
        if (recapScene !== 'intro') mountRecapScene(recapScene);
    } catch (error) {
        // Error screen is already shown by init()
        hidePreloader();
        console.error('Initialization failed:', error);
    }
});

// Scene entry uses the same original renderers as the full flipbook journey.
function mountRecapScene(scene) {
    if (peepTimeline) peepTimeline.kill();
    introEntranceTimeline?.kill();
    gsap.killTweensOf([notepad, introCover]);
    introCover.style.display = 'none';
    introContentBelow.style.display = 'none';
    gsap.set('.notepad-anim', { opacity: 1, y: 0 });
    gsap.set('.notepad', { x: 0, y: 0, scale: 1, rotation: 0 });
    notepad.classList.add('expanded');
    stage.classList.add('expanded');
    gsap.set('.top-half, .bottom-half, #brand-logo', { opacity: 1 });
    hideSnowfall();
    currentQuestionIndex = scene === 'summary' ? questions.length : 0;
    clearCard(activeCard); clearCard(nextCard);
    gsap.set(activeCard, { rotationX: 0, zIndex: 3 });
    gsap.set(nextCard, { rotationX: 0, zIndex: 2 });
    renderTopContent(questions[currentQuestionIndex] || null);
    renderCard(activeCard, currentQuestionIndex);
    renderCard(nextCard, Math.min(currentQuestionIndex + 1, questions.length));
    if (scene === 'summary') {
        topContent.style.backgroundImage = 'url(assets/outro-top.png)';
        topContent.style.backgroundSize = 'cover';
        topContent.style.backgroundPosition = 'center bottom';
        updateSwipeHintForOutro();
        startConfetti();
    }
    enableTopHalfSwipeBack();
}

function showRecapDialog(title, message, imageURL) {
    stopAutoFlipTimer();
    const previousFocus = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'recap-dialog';
    const heading = document.createElement('h2'); heading.textContent = title;
    heading.id = 'recap-dialog-title'; dialog.setAttribute('aria-labelledby', heading.id);
    const copy = document.createElement('p'); copy.textContent = message;
    dialog.append(heading, copy);
    if (imageURL) { const img = document.createElement('img'); img.src = imageURL; img.alt = 'Your PayZapp Recap share card with sample activity'; dialog.append(img); }
    const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close preview';
    close.onclick = () => dialog.close(); dialog.append(close);
    dialog.addEventListener('close', () => { dialog.remove(); previousFocus?.focus(); });
    document.body.append(dialog); dialog.showModal(); close.focus();
}

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        [correctSound, wrongSound, pageFlipAudio].forEach(sound => sound.pause());
        stopAutoFlipTimer(); gsap.globalTimeline.pause();
    } else gsap.globalTimeline.resume();
});
window.addEventListener('pagehide', () => {
    [correctSound, wrongSound, pageFlipAudio].forEach(sound => sound.pause());
    stopAutoFlipTimer();
});
document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]')) return;
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[role="button"]')) {
        event.preventDefault(); event.target.click(); return;
    }
    if (event.key === 'ArrowUp' && hasAnsweredCurrentQuestion && !isFlipping && currentQuestionIndex < questions.length) {
        event.preventDefault(); flipPage();
    } else if (event.key === 'ArrowDown' && !isFlipping && introCover.style.display === 'none') {
        event.preventDefault(); flipPageBack();
    }
});
