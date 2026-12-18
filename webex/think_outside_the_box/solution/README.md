# Think Outside The Box Solution

- After signing up and logging in you can see that the application lets you store text in any of the 4 boxes and you can either unset the boxes or read text stored in it, but you need password for this
- The description hints about admin having the flag in his box
- You can inspect the `app.js` and it shows routine of admin bot which first tries to check the authentication, if they are admin then they check if the box is empty or not, if it is then they run the integrity check to set box back to its default values
- Also `app.js` has a quirk where you can change the redirect in continue button of login page using `?redirect=` parameter
- It doesn't sanitize anything, thus this can be used to break out of html element
- Also cookie is http only, so you can't just get the cookie by XSS and sending link to admin
- If you check requests then there is `csp-report` which is very weird to have in such a challenge
- If you notice, whenever you try to break out of element and try someething similar to XSS then it triggers to csp-report
- Thus you have something where you can reflect your own input
- You can use this for CRLF and add your own headers, just attach any parameter with `/csp-repport`
- Thus you can use headers such as `Set-Cookie` and set your cookie for admin
- But you need to be careful and make it such a way that it doesn't break the admin routine
- Also you can't just change admin cookie as it already has a `jwt` cookie
- Pseudo code of `server.js` and package mentions the cookie parser
- This leads us to [this](https://kalawy.medium.com/cookie-shadowing-and-csp-bypass-to-read-httponly-cookie-way-too-easy-conctf-finals-0de7dda28ee6)
- Thus we can use specific paths to override cookie as per the admin bot routine
- So we can use following [script](solve.py) to solve the challenge
