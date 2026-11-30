const menuButton=document.querySelector("#menu-btn");
    const navLinks=document.querySelector("#nav-links");
    menuButton.addEventListener("click",()=>{
      const open=navLinks.classList.toggle("open");
      menuButton.setAttribute("aria-expanded",open);
    });
    navLinks.addEventListener("click",e=>{
      if(e.target.closest("a")) navLinks.classList.remove("open");
    });

    const chips=[...document.querySelectorAll(".chip")];
    const cards=[...document.querySelectorAll(".product-card")];
    const cultureFilters=["filipino","japan","europe","southasia","china"];
    const cultureMeta=[
      {key:"filipino",title:"Philippines",label:"Filipino traditions"},
      {key:"japan",title:"Japan",label:"Japanese traditions"},
      {key:"europe",title:"Europe",label:"European traditions"},
      {key:"southasia",title:"India & Persia",label:"South Asian traditions"},
      {key:"china",title:"China",label:"Chinese traditions"}
    ];
    const cultureSections=document.querySelector("#culture-sections");
    const originalGrid=document.querySelector(".product-grid");
    cultureMeta.forEach(meta=>{
      const section=document.createElement("section");
      section.className="culture-section";
      section.id="culture-"+meta.key;
      section.dataset.culture=meta.key;
      section.innerHTML='<div class="culture-heading"><h3>'+meta.title+'</h3><span>'+meta.label+'</span></div><div class="culture-grid"></div>';
      cards.filter(card=>card.dataset.culture===meta.key).forEach(card=>{
        section.querySelector(".culture-grid").appendChild(card);
      });
      cultureSections.appendChild(section);
    });
    if(originalGrid) originalGrid.style.display="none";

    let activeFilter="all";
    const searchInput=document.querySelector("#sword-search");
    const searchStatus=document.querySelector("#search-status");
    function applyFilters(){
      const query=searchInput.value.trim().toLowerCase();
      let visibleCount=0;
      cards.forEach(card=>{
        const typeMatch=card.dataset.type===activeFilter;
        const cultureMatch=card.dataset.culture===activeFilter;
        const filterMatch=activeFilter==="all"||typeMatch||cultureMatch;
        const textMatch=!query||card.textContent.toLowerCase().includes(query);
        card.hidden=!(filterMatch&&textMatch);
        if(!card.hidden) visibleCount++;
      });
      cultureMeta.forEach(meta=>{
        const section=document.querySelector("#culture-"+meta.key);
        const sectionMatches=activeFilter==="all"||activeFilter===meta.key||!cultureFilters.includes(activeFilter);
        section.hidden=!sectionMatches||!section.querySelector(".product-card:not([hidden])");
      });
      chips.forEach(chip=>chip.classList.toggle("active",chip.dataset.filter===activeFilter));
      searchStatus.textContent=query?visibleCount+" sword"+(visibleCount===1?"":"s")+" found":"";
    }

    function filterCards(filter){
      activeFilter=filter;
      applyFilters();
    }
    chips.forEach(chip=>chip.addEventListener("click",()=>filterCards(chip.dataset.filter)));
    document.querySelectorAll("[data-filter-link]").forEach(link=>{
      link.addEventListener("click",()=>filterCards(link.dataset.filterLink));
    });
    searchInput.addEventListener("input",applyFilters);
    document.querySelector("#search-toggle").addEventListener("click",()=>{
      document.querySelector("#collection").scrollIntoView({behavior:"smooth"});
      setTimeout(()=>searchInput.focus(),350);
    });

    const cart=new Map();
    const cartModal=document.querySelector("#cart-modal");
    const cartItems=document.querySelector("#cart-items");
    const cartCount=document.querySelector("#cart-count");
    function renderCart(){
      cartItems.replaceChildren();
      let itemCount=0;
      if(cart.size===0){
        const empty=document.createElement("p");
        empty.className="empty-cart";
        empty.textContent="Your cart is empty.";
        cartItems.appendChild(empty);
      }
      cart.forEach((quantity,name)=>{
        itemCount+=quantity;
        const row=document.createElement("div");
        row.className="cart-line";
        const item=document.createElement("div");
        const title=document.createElement("strong");
        title.textContent=name;
        const note=document.createElement("small");
        note.textContent="Listed price charged at checkout";
        item.append(title,note);
        const controls=document.createElement("div");
        const decrease=document.createElement("button");
        decrease.type="button";
        decrease.textContent="−";
        decrease.setAttribute("aria-label","Remove one "+name);
        decrease.addEventListener("click",()=>{
          const current=cart.get(name);
          if(current<=1) cart.delete(name);
          else cart.set(name,current-1);
          renderCart();
        });
        const amount=document.createElement("span");
        amount.textContent=" "+quantity+" ";
        const increase=document.createElement("button");
        increase.type="button";
        increase.textContent="+";
        increase.setAttribute("aria-label","Add one "+name);
        increase.addEventListener("click",()=>{
          cart.set(name,cart.get(name)+1);
          renderCart();
        });
        controls.append(decrease,amount,increase);
        row.append(item,controls);
        cartItems.appendChild(row);
      });
      cartCount.textContent=String(itemCount);
    }
    cards.forEach(card=>{
      const button=card.querySelector("[data-inquire]");
      button.className="add-to-cart";
      button.textContent="Add to cart";
      button.setAttribute("aria-label","Add "+button.dataset.inquire+" to cart");
      button.addEventListener("click",()=>{
        const name=button.dataset.inquire;
        cart.set(name,(cart.get(name)||0)+1);
        renderCart();
        button.textContent="Added";
        setTimeout(()=>{button.textContent="Add to cart"},900);
      });
    });
    document.querySelector("#cart-open").addEventListener("click",()=>{
      cartModal.classList.add("open");
      cartModal.setAttribute("aria-hidden","false");
    });
    function closeCart(){
      cartModal.classList.remove("open");
      cartModal.setAttribute("aria-hidden","true");
    }
    document.querySelector("#cart-close").addEventListener("click",closeCart);
    cartModal.addEventListener("click",event=>{if(event.target===cartModal) closeCart()});
    document.addEventListener("keydown",event=>{if(event.key==="Escape") closeCart()});
    document.querySelector("#checkout-form").addEventListener("submit",async event=>{
      event.preventDefault();
      const message=document.querySelector("#checkout-message");
      if(cart.size===0){
        message.textContent="Add at least one item before checkout.";
        return;
      }
      const submitButton=event.currentTarget.querySelector('button[type="submit"]');
      submitButton.disabled=true;
      message.textContent="Connecting to secure checkout…";
      try{
        const response=await fetch("/api/checkout-sessions",{
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({items:[...cart].map(([name,quantity])=>({name,quantity}))})
        });
        const result=await response.json();
        if(!response.ok) throw new Error(result.error||"Unable to start checkout.");
        const checkoutUrl=new URL(result.checkoutUrl);
        if(checkoutUrl.protocol!=="https:"||checkoutUrl.hostname!=="checkout.paymongo.com"){
          throw new Error("The payment provider returned an invalid checkout address.");
        }
        message.textContent="Redirecting to PayMongo…";
        window.location.assign(checkoutUrl.href);
      }catch(error){
        message.textContent=error instanceof Error
          ? error.message
          : "Unable to connect to secure checkout. Please try again.";
        submitButton.disabled=false;
      }
    });
    document.querySelector("#newsletter-form").addEventListener("submit",event=>{
      event.preventDefault();
      const email=new FormData(event.currentTarget).get("email");
      const subject=encodeURIComponent("Pamana newsletter signup");
      const body=encodeURIComponent("Please add this email to the Pamana mailing list: "+email);
      document.querySelector("#signup-message").textContent="Opening your email app to confirm your signup request.";
      window.location.href="mailto:renzodagpin12@gmail.com?subject="+subject+"&body="+body;
    });

    document.querySelectorAll(".faq-item button").forEach(button=>{
      button.addEventListener("click",()=>{
        const item=button.parentElement;
        item.classList.toggle("open");
      });
    });
    document.querySelector("#year").textContent=new Date().getFullYear();

    const checkoutStatus=new URLSearchParams(window.location.search);
    const paymentReturnMessage=document.querySelector("#payment-return-message");
    if(checkoutStatus.get("checkout")==="returned"){
      const reference=checkoutStatus.get("reference");
      paymentReturnMessage.textContent="Returned from PayMongo. We still need to verify payment before confirming your order."
        +(reference?" Reference: "+reference+".":"");
      paymentReturnMessage.hidden=false;
    }else if(checkoutStatus.get("checkout")==="cancelled"){
      paymentReturnMessage.textContent="Checkout was cancelled or not completed. Check your PayMongo status before trying again.";
      paymentReturnMessage.hidden=false;
    }

    const sequence = ["h", "e", "s", "o", "y", "a", "m"];
let position = 0;
let resetTimer;

document.addEventListener("keydown", (event) => {
  const typing = event.target instanceof HTMLElement &&
    (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName));
  if (typing) return;

  const key = event.key.toLowerCase();
  position = key === sequence[position] ? position + 1 : (key === sequence[0] ? 1 : 0);
  clearTimeout(resetTimer);

  if (position === sequence.length) {
    position = 0;
    window.location.href = "rickroll.html";
  } else {
    resetTimer = setTimeout(() => { position = 0; }, 1000);
  }
});
